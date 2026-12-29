/* MES YouTube Audio Analyzer: pure maths (window.MESYA; node: require('./lib.js')). No DOM here.
 *
 * MESYA.parseLink(text)        -> what a pasted link is (YouTube, 3Speak, Rumble, Odysee, BitChute, X, Substack, a direct media file ...),
 *                                 with the site's own embed player address where the site offers one.
 * new MESYA.Analyzer(sr, nch)  -> a STREAMING analyzer: feed(channels) any number of times (a decoded file in chunks, or live tab audio),
 *                                 then summary() / series. Everything the page draws comes from what it keeps, so the raw audio never has
 *                                 to stay in memory: loudness per 100 ms (ITU-R BS.1770-4 K-weighting, EBU R128 gating, LRA per EBU Tech 3342),
 *                                 true peak (4x oversampling), sample peaks per 10 ms for the waveform, plain RMS per 100 ms, clipping,
 *                                 DC offset, stereo correlation / balance, a log-frequency spectrogram and the long-term average spectrum.
 * MESYA.silences(...)          -> quiet stretches from the 100 ms RMS series, MESYA.loudest(...) -> the loudest moments,
 * MESYA.targets(lufs, tp)      -> what YouTube / Spotify / Apple / podcasts / broadcast would do to this loudness.
 */
(function (root) {
	"use strict";
	var Y = {};
	var LOG10 = Math.log(10);
	function db(x) { return x > 0 ? 20 * Math.log(x) / LOG10 : -Infinity; }
	function pdb(p) { return p > 0 ? 10 * Math.log(p) / LOG10 : -Infinity; }
	Y.db = db; Y.pdb = pdb;

	/* ---------- links ---------- */
	var MEDIA = /\.(mp3|m4a|aac|wav|wave|flac|ogg|oga|opus|weba|mp4|m4v|webm|mov|mkv|3gp)$/i;
	function tParam(v) {
		if (!v) return 0; v = String(v).toLowerCase();
		if (/^\d+(\.\d+)?$/.test(v)) return Math.floor(+v);
		var m = v.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/); if (!m || !m[0]) return 0;
		return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
	}
	Y.tParam = tParam;
	Y.SITES = {
		youtube: "YouTube", "3speak": "3Speak", rumble: "Rumble", odysee: "Odysee", bitchute: "BitChute", vimeo: "Vimeo", x: "X", substack: "Substack",
		direct: "Media file", other: "Web page"
	};
	/* -> {ok, kind, name, id, embed (iframe URL or null), watch (link to open), start (s), reason} */
	Y.parseLink = function (text) {
		var s = String(text == null ? "" : text).trim();
		if (!s) return { ok: false, reason: "Paste a link first." };
		if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
		var u; try { u = new URL(s); } catch (e) { return { ok: false, reason: "That is not a web link." }; }
		if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, reason: "Only http:// and https:// links work here." };
		var h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ""), p = u.pathname, q = u.searchParams, m;
		var out = function (kind, id, embed, extra) { var o = { ok: true, kind: kind, name: Y.SITES[kind], id: id || null, embed: embed || null, watch: u.toString(), start: 0 }; for (var k in extra || {}) o[k] = extra[k]; return o; };
		/* YouTube */
		var yt = null;
		if (h === "youtu.be") yt = p.split("/")[1];
		else if (h === "youtube.com" || h === "youtube-nocookie.com") {
			if (p === "/watch") yt = q.get("v");
			else if ((m = p.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/))) yt = m[1];
		}
		if (yt != null) {
			if (!/^[A-Za-z0-9_-]{11}$/.test(yt)) return { ok: false, reason: "That YouTube link has no video id in it." };
			var st = tParam(q.get("t") || q.get("start") || (u.hash.match(/t=([0-9hms.]+)/) || [])[1]);
			return out("youtube", yt, "https://www.youtube-nocookie.com/embed/" + yt + "?rel=0&playsinline=1&autoplay=0" + (st ? "&start=" + st : ""),
				{ watch: "https://www.youtube.com/watch?v=" + yt + (st ? "&t=" + st + "s" : ""), start: st });
		}
		/* 3Speak: 3speak.tv/watch?v=user/permlink, 3speak.tv/@user/permlink (new site), play.3speak.tv/watch|embed?v=user/permlink */
		if (/(^|\.)3speak\.(tv|co|online)$/.test(h)) {
			var v3 = q.get("v") || ((m = p.match(/^\/(?:(?:watch|embed|video|v)\/)?@?([a-z0-9.-]{3,16}\/[a-z0-9-]+)\/?$/i)) ? m[1] : "");
			if (!/^[a-z0-9.-]{3,16}\/[a-z0-9-]{1,255}$/i.test(v3)) return { ok: false, reason: "That 3Speak link has no video in it (it should look like 3speak.tv/@user/video or end in ?v=user/permlink)." };
			return out("3speak", v3, "https://play.3speak.tv/embed?v=" + v3, { watch: "https://3speak.tv/watch?v=" + v3 });
		}
		/* Rumble: only /embed/<id>/ links can be embedded (the id in a normal rumble.com/v... page link is a different one) */
		if (h === "rumble.com") {
			if ((m = p.match(/^\/embed\/([a-z0-9]+)\/?/i))) return out("rumble", m[1], "https://rumble.com/embed/" + m[1] + "/");
			return out("rumble", null, null);
		}
		/* Odysee: odysee.com/@channel:x/video:y or odysee.com/video:y */
		if (h === "odysee.com") {
			var op = p.replace(/^\/\$\/embed/, "").replace(/^\/+/, "");
			try { op = decodeURIComponent(op); } catch (e) { /* keep as is */ }
			if (!op || /^\$\//.test(op) || !/[^/]+(:[0-9a-f]+)?$/i.test(op) || /^@[^/]+\/?$/.test(op)) return out("odysee", null, null);
			var enc = op.split("/").map(encodeURIComponent).join("/");
			return out("odysee", op, "https://odysee.com/$/embed/" + enc);
		}
		/* BitChute */
		if (h === "bitchute.com" || h === "old.bitchute.com") {
			if ((m = p.match(/^\/(?:video|embed)\/([A-Za-z0-9_-]{6,32})\/?/))) return out("bitchute", m[1], "https://www.bitchute.com/embed/" + m[1] + "/", { watch: "https://www.bitchute.com/video/" + m[1] + "/" });
			return out("bitchute", null, null);
		}
		/* Vimeo: vimeo.com/<id>[/<hash>], vimeo.com/channels|groups|showcase/.../<id>, player.vimeo.com/video/<id>?h=<hash>
		   (the hash is what lets an unlisted video play; kept in the embed link) */
		if (h === "vimeo.com" || h === "player.vimeo.com") {
			var vm = null, vh = q.get("h") || "";
			if ((m = p.match(/^\/(?:video\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?\/?$/i))) { vm = m[1]; if (m[2]) vh = m[2]; }
			else if ((m = p.match(/^\/(?:channels\/[^/]+|groups\/[^/]+\/videos|showcase\/\d+\/video|album\/\d+\/video)\/(\d{5,12})\/?$/i))) vm = m[1];
			if (!vm) return out("vimeo", null, null);
			if (!/^[0-9a-f]{0,20}$/i.test(vh)) vh = "";
			var vst = tParam((u.hash.match(/t=([0-9hms.]+)/) || [])[1] || q.get("t"));
			return out("vimeo", vm, "https://player.vimeo.com/video/" + vm + "?" + (vh ? "h=" + vh + "&" : "") + "dnt=1&playsinline=1" + (vst ? "#t=" + vst + "s" : ""),
				{ watch: "https://vimeo.com/" + vm + (vh ? "/" + vh : "") + (vst ? "#t=" + vst + "s" : ""), start: vst, hash: vh || "" });
		}
		/* X / Twitter: the tweet's own embed page plays its video */
		if (h === "x.com" || h === "twitter.com" || h === "mobile.twitter.com" || h === "fxtwitter.com" || h === "vxtwitter.com") {
			if ((m = p.match(/\/status(?:es)?\/(\d{5,25})/))) return out("x", m[1], "https://platform.twitter.com/embed/Tweet.html?id=" + m[1] + "&dnt=true", { watch: "https://x.com/i/status/" + m[1] });
			return out("x", null, null);
		}
		if (h === "substack.com" || /\.substack\.com$/.test(h)) return out("substack", null, null);
		if (MEDIA.test(p)) return out("direct", null, null, { file: decodeURIComponent(p.split("/").pop() || "audio") });
		return out("other", null, null);
	};

	/* ---------- reading a whole video's sound without playing it (3Speak HLS, Odysee MP4) ---------- */
	/* HLS playlist -> {variants: [{bw, res, url}], segments: [{url, dur}], total} (urls made absolute against base) */
	Y.parseM3U8 = function (text, base) {
		var lines = String(text || "").split(/\r?\n/), out = { variants: [], segments: [], total: 0 }, pend = null, dur = null;
		var abs = function (x) { try { return new URL(x, base).toString(); } catch (e) { return x; } };
		for (var i = 0; i < lines.length; i++) {
			var l = lines[i].trim(); if (!l) continue;
			if (/^#EXT-X-STREAM-INF:/i.test(l)) { var bw = l.match(/BANDWIDTH=(\d+)/i), rs = l.match(/RESOLUTION=(\d+x\d+)/i); pend = { bw: bw ? +bw[1] : 0, res: rs ? rs[1] : "" }; continue; }
			if (/^#EXTINF:/i.test(l)) { dur = parseFloat(l.slice(8)) || 0; continue; }
			if (l[0] === "#") continue;
			if (pend) { pend.url = abs(l); out.variants.push(pend); pend = null; }
			else { out.segments.push({ url: abs(l), dur: dur || 0 }); out.total += dur || 0; dur = null; }
		}
		return out;
	};
	/* the rendition with the smallest bandwidth (the sound is the same in every one) */
	/* 3Speak's embed API (Nov 2026) answers with its relay play.3speak.tv/hls?u=<manifest>. Late Nov 2026 the manifests behind it moved to
	   s3.3speak.tv and the old IPFS address answers 403, so the relay (CORS-open; its playlists and parts point at the relay too) is kept
	   as it is. Earlier this unwrapped it. */
	Y.speakUrl = function (u) { return u; };
	/* play HLS with hls.js wherever Media Source exists (native HLS only where it doesn't: iPhone Safari); Chrome now says "maybe" to HLS
	   but fails on some streams */
	Y.hlsNative = function (v, w) { w = w || (typeof window !== "undefined" ? window : {}); return !(w.MediaSource || w.ManagedMediaSource) && !!(v && v.canPlayType && v.canPlayType("application/vnd.apple.mpegurl")); };
	Y.lightest = function (vs) { return (vs || []).slice().sort(function (a, b) { return (a.bw || 9e15) - (b.bw || 9e15); })[0] || null; };
	/* MPEG-TS bytes -> the AAC (ADTS) bytes of its first audio stream, or null when it has none */
	Y.tsAudio = function (u8, st) {
		st = st || {}; var n = u8.length, parts = [], len = 0, i;
		for (i = 0; i + 188 <= n; i += 188) {
			if (u8[i] !== 0x47) { var j = u8.indexOf(0x47, i + 1); if (j < 0) break; i = j - 188; continue; }
			var pusi = u8[i + 1] & 0x40, pid = ((u8[i + 1] & 0x1f) << 8) | u8[i + 2], afc = (u8[i + 3] >> 4) & 3, p = i + 4;
			if (afc === 2) continue;
			if (afc === 3) p += 1 + u8[i + 4];
			if (p >= i + 188) continue;
			if (pid === 0 && pusi) { p += 1 + u8[p]; st.pmt = ((u8[p + 10] & 0x1f) << 8) | u8[p + 11]; continue; }
			if (st.pmt != null && pid === st.pmt && pusi) {
				p += 1 + u8[p];
				var secLen = ((u8[p + 1] & 0x0f) << 8) | u8[p + 2], end = Math.min(i + 188, p + 3 + secLen - 4), info = ((u8[p + 10] & 0x0f) << 8) | u8[p + 11], q = p + 12 + info;
				while (q + 5 <= end) { var type = u8[q], epid = ((u8[q + 1] & 0x1f) << 8) | u8[q + 2], el = ((u8[q + 3] & 0x0f) << 8) | u8[q + 4]; if (type === 0x0f && st.apid == null) st.apid = epid; q += 5 + el; }
				continue;
			}
			if (st.apid == null || pid !== st.apid) continue;
			if (pusi) { if (u8[p] !== 0 || u8[p + 1] !== 0 || u8[p + 2] !== 1) continue; p += 9 + u8[p + 8]; }
			if (p < i + 188) { parts.push(u8.subarray(p, i + 188)); len += i + 188 - p; }
		}
		if (!len) return null;
		var out = new Uint8Array(len), o = 0; parts.forEach(function (x) { out.set(x, o); o += x.length; });
		return out;
	};
	/* ADTS bytes -> [{o: offset, l: length}] whole frames, plus {sr, ch} from the first header */
	Y.ADTS_SR = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
	Y.adtsFrames = function (u8) {
		var fr = [], i = 0, n = u8.length, sr = 0, ch = 0;
		while (i + 7 <= n) {
			if (u8[i] !== 0xff || (u8[i + 1] & 0xf6) !== 0xf0) { i++; continue; }
			var l = ((u8[i + 3] & 3) << 11) | (u8[i + 4] << 3) | (u8[i + 5] >> 5);
			if (l < 7 || i + l > n) break;
			if (!sr) { sr = Y.ADTS_SR[(u8[i + 2] >> 2) & 15] || 0; ch = ((u8[i + 2] & 1) << 2) | (u8[i + 3] >> 6); }
			fr.push({ o: i, l: l }); i += l;
		}
		return { frames: fr, sr: sr, ch: ch, used: i };
	};
	/* odysee.com/@chan:x/name:y path -> lbry://@chan#x/name#y */
	Y.lbryUrl = function (path) { return "lbry://" + String(path || "").split("/").map(function (s) { return s.replace(/:([0-9a-f]+)$/i, "#$1"); }).join("/"); };

	/* ---------- small DSP ---------- */
	/* BS.1770 K-weighting: high shelf (+4 dB, ~1.5 kHz) then high pass (~38 Hz), coefficients for any rate */
	Y.kCoefs = function (sr) {
		var G = 3.999843853973347, f1 = 1681.974450955533, Q1 = 0.7071752369554196, K = Math.tan(Math.PI * f1 / sr), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
		var a0 = 1 + K / Q1 + K * K, s1 = { b0: (Vh + Vb * K / Q1 + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q1 + K * K) / a0, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q1 + K * K) / a0 };
		var f2 = 38.13547087602444, Q2 = 0.5003270373238773, K2 = Math.tan(Math.PI * f2 / sr), a02 = 1 + K2 / Q2 + K2 * K2;
		var s2 = { b0: 1, b1: -2, b2: 1, a1: 2 * (K2 * K2 - 1) / a02, a2: (1 - K2 / Q2 + K2 * K2) / a02 };
		return [s1, s2];
	};
	/* in-place radix-2 FFT on re / im (length a power of two) */
	Y.fft = function (re, im) {
		var n = re.length, i, j, k, l;
		for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
		for (l = 2; l <= n; l <<= 1) {
			var ang = -2 * Math.PI / l, wr = Math.cos(ang), wi = Math.sin(ang), h2 = l >> 1;
			for (i = 0; i < n; i += l) {
				var cr = 1, ci = 0;
				for (k = 0; k < h2; k++) {
					var a = i + k, b = a + h2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
					re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
					var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
				}
			}
		}
	};
	/* 4x oversampling taps (windowed sinc, 12 taps either side), phases 1/4, 2/4, 3/4 */
	var TP_H = 12, TP = (function () {
		var t = [], ph, j;
		for (ph = 1; ph < 4; ph++) { var row = new Float64Array(2 * TP_H), fr = ph / 4; for (j = -TP_H + 1; j <= TP_H; j++) { var d = j - fr, s = Math.sin(Math.PI * d) / (Math.PI * d), w = 0.5 + 0.5 * Math.cos(Math.PI * d / TP_H); row[j + TP_H - 1] = s * w; } t.push(row); }
		return t;
	})();

	/* growable typed arrays */
	function Grow(T, n) { this.T = T; this.a = new T(n || 1024); this.n = 0; }
	Grow.prototype.push = function (v) { if (this.n === this.a.length) { var b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; };
	Grow.prototype.view = function () { return this.a.subarray(0, this.n); };
	Y.Grow = Grow;

	/* spectrogram bands: NB log-spaced bands from 30 Hz to the Nyquist frequency (top 20 kHz) */
	Y.SPEC_N = 2048; Y.SPEC_BANDS = 192;
	Y.bandEdges = function (sr, n, nb) {
		var lo = 30, hi = Math.min(20000, sr / 2), e = [], i;
		for (i = 0; i <= nb; i++) { var f = lo * Math.pow(hi / lo, i / nb); e.push(Math.max(1, Math.min(n / 2, Math.round(f * n / sr)))); }
		return e;
	};
	Y.bandFreq = function (sr, nb, i) { var lo = 30, hi = Math.min(20000, sr / 2); return lo * Math.pow(hi / lo, (i + 0.5) / nb); };

	/* ---------- the streaming analyzer ---------- */
	function Analyzer(sr, nch, opts) {
		opts = opts || {};
		this.sr = sr; this.nch = Math.max(1, Math.min(2, nch || 1)); this.n = 0;
		var kc = Y.kCoefs(sr); this.k1 = kc[0]; this.k2 = kc[1];
		this.kst = []; for (var c = 0; c < this.nch; c++) this.kst.push(new Float64Array(8));   // x1 x2 y1 y2 (stage 1), x1 x2 y1 y2 (stage 2)
		this.SB = Math.max(1, Math.round(sr / 10));     // 100 ms sub-block
		this.WB = Math.max(1, Math.round(sr / 100));    // 10 ms waveform block
		this.kblk = new Grow(Float64Array);             // K-weighted mean square per 100 ms (channels summed)
		this.rblk = new Grow(Float32Array);             // plain mean square per 100 ms (channel mean)
		this.zblk = new Grow(Uint8Array);               // 1 = the whole 100 ms is exact digital zero
		this.wmin = []; this.wmax = []; for (c = 0; c < this.nch; c++) { this.wmin.push(new Grow(Float32Array)); this.wmax.push(new Grow(Float32Array)); }
		this.ka = 0; this.ra = 0; this.za = true; this.sbi = 0;
		this.wlo = []; this.whi = []; this.wbi = 0; for (c = 0; c < this.nch; c++) { this.wlo.push(Infinity); this.whi.push(-Infinity); }
		this.peak = []; this.sum = []; this.sq = []; for (c = 0; c < this.nch; c++) { this.peak.push(0); this.sum.push(0); this.sq.push(0); }
		this.peakAt = 0; this.pmax = 0; this.lr = 0; this.mid = 0; this.side = 0;
		/* true peak: history of the last 2*TP_H samples per channel */
		this.tph = []; for (c = 0; c < this.nch; c++) this.tph.push(new Float64Array(4 * TP_H));   // each sample written twice: the window is always h[p+1 .. p+2H]
		this.tpi = 0; this.tp = 0; this.tpAt = 0;
		/* clipping: runs of 3+ samples at full scale */
		this.clipRun = []; for (c = 0; c < this.nch; c++) this.clipRun.push(0);
		this.clips = 0; this.clipAt = []; this.clipLim = opts.clipLevel || 0.9995;
		/* spectrogram */
		this.FN = opts.fftSize || Y.SPEC_N; this.NB = opts.bands || Y.SPEC_BANDS;
		this.edges = Y.bandEdges(sr, this.FN, this.NB);
		this.win = new Float64Array(this.FN); for (var i = 0; i < this.FN; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / this.FN);
		this.wsum = 0; for (i = 0; i < this.FN; i++) this.wsum += this.win[i];
		this.fbuf = new Float64Array(this.FN); this.fi = 0;
		this.re = new Float64Array(this.FN); this.im = new Float64Array(this.FN);
		this.spec = new Grow(Uint8Array, this.NB * 256); this.cols = 0;
		this.ltas = new Float64Array(this.FN / 2 + 1); this.ltasN = 0;
		this.last = new Float32Array(this.NB);          // newest column in dB (live spectrum)
	}
	Y.SPEC_FLOOR = -110;                                  // dBFS mapped to 0 in the spectrogram bytes; 0 dBFS -> 255
	Analyzer.prototype.feed = function (ch) {
		var nch = this.nch, len = ch[0].length, i, c, x;
		var A = ch[0], B = nch > 1 ? (ch[1] || ch[0]) : null, k1 = this.k1, k2 = this.k2, SB = this.SB, WB = this.WB;
		var thr = this.clipLim, tph = this.tph, H2 = 2 * TP_H;
		for (i = 0; i < len; i++) {
			var kz = 0, rz = 0, mono = 0;
			for (c = 0; c < nch; c++) {
				x = c === 0 ? A[i] : B[i];
				if (x !== x) x = 0;
				/* K-weighting */
				var s = this.kst[c];
				var y1 = k1.b0 * x + k1.b1 * s[0] + k1.b2 * s[1] - k1.a1 * s[2] - k1.a2 * s[3]; s[1] = s[0]; s[0] = x; s[3] = s[2]; s[2] = y1;
				var y2 = y1 - 2 * s[4] + s[5] - k2.a1 * s[6] - k2.a2 * s[7]; s[5] = s[4]; s[4] = y1; s[7] = s[6]; s[6] = y2;
				kz += y2 * y2; rz += x * x; mono += x;
				var ax = x < 0 ? -x : x;
				if (ax > this.peak[c]) this.peak[c] = ax; if (ax > this.pmax) { this.pmax = ax; this.peakAt = this.n; }
				this.sum[c] += x; this.sq[c] += x * x;
				if (x < this.wlo[c]) this.wlo[c] = x; if (x > this.whi[c]) this.whi[c] = x;
				if (x !== 0) this.za = false;
				/* clipping */
				if (ax >= thr) { if (++this.clipRun[c] === 3) { this.clips++; if (this.clipAt.length < 400) this.clipAt.push(this.n / this.sr); } } else this.clipRun[c] = 0;
				/* true peak: the sample TP_H back sits between h[TP_H-1] and h[TP_H]; only work it out where it could beat the max so far */
				var h = tph[c], p0 = this.tpi; h[p0] = x; h[p0 + H2] = x; var o = p0 + 1;     // window h[o .. o+H2-1], oldest first
				var mid = h[o + TP_H - 1], nb = h[o + TP_H];
				var near = (mid < 0 ? -mid : mid) > this.tp * 0.6 || (nb < 0 ? -nb : nb) > this.tp * 0.6;
				if (near) {
					var am = mid < 0 ? -mid : mid; if (am > this.tp) { this.tp = am; this.tpAt = this.n - TP_H; }
					for (var ph = 0; ph < 3; ph++) { var row = TP[ph], acc = 0; for (var j = 0; j < H2; j++) acc += row[j] * h[o + j]; if (acc < 0) acc = -acc; if (acc > this.tp) { this.tp = acc; this.tpAt = this.n - TP_H; } }
				}
			}
			if (++this.tpi === H2) this.tpi = 0;
			if (nch === 2) { var L = A[i], R = B[i]; this.lr += L * R; var md = (L + R) * 0.5, sd = (L - R) * 0.5; this.mid += md * md; this.side += sd * sd; }
			this.ka += kz; this.ra += rz / nch;
			/* spectrogram input: mono mix */
			this.fbuf[this.fi++] = mono / nch;
			if (this.fi === this.FN) { this._col(); this.fi = 0; }
			this.n++;
			if (++this.sbi === SB) { this.kblk.push(this.ka / SB); this.rblk.push(this.ra / SB); this.zblk.push(this.za ? 1 : 0); this.ka = 0; this.ra = 0; this.za = true; this.sbi = 0; }
			if (++this.wbi === WB) { for (c = 0; c < nch; c++) { this.wmin[c].push(this.wlo[c]); this.wmax[c].push(this.whi[c]); this.wlo[c] = Infinity; this.whi[c] = -Infinity; } this.wbi = 0; }
		}
	};
	Analyzer.prototype._col = function () {
		var N = this.FN, re = this.re, im = this.im, i, b, w = this.win, f = this.fbuf, e = this.edges, NB = this.NB;
		for (i = 0; i < N; i++) { re[i] = f[i] * w[i]; im[i] = 0; }
		Y.fft(re, im);
		var norm = 4 / (this.wsum * this.wsum);         // a full-scale sine reads 0 dB in its bin
		var lt = this.ltas;
		for (i = 0; i <= N / 2; i++) lt[i] += (re[i] * re[i] + im[i] * im[i]) * norm;
		this.ltasN++;
		var span = 255 / -Y.SPEC_FLOOR;
		for (b = 0; b < NB; b++) {
			var lo = e[b], hi = Math.max(lo + 1, e[b + 1]), mx = 0;
			for (i = lo; i < hi; i++) { var p = (re[i] * re[i] + im[i] * im[i]) * norm; if (p > mx) mx = p; }
			var d = pdb(mx); this.last[b] = d;
			var v = Math.round((d - Y.SPEC_FLOOR) * span); this.spec.push(v < 0 ? 0 : v > 255 ? 255 : v);
		}
		this.cols++;
	};
	Analyzer.prototype.duration = function () { return this.n / this.sr; };

	/* loudness of one block range: mean of K-weighted sub-blocks [a, b) -> LUFS */
	function lufsOf(k, a, b) { var s = 0; for (var i = a; i < b; i++) s += k[i]; return b > a ? -0.691 + pdb(s / (b - a)) : -Infinity; }
	Y.lufsOf = lufsOf;
	/* momentary (400 ms) and short-term (3 s) loudness at each 100 ms step (value at the END of each window) */
	Analyzer.prototype.series = function () {
		var k = this.kblk.view(), n = k.length, mom = new Float32Array(n), st = new Float32Array(n), cs = new Float64Array(n + 1), i;
		for (i = 0; i < n; i++) cs[i + 1] = cs[i] + k[i];
		for (i = 0; i < n; i++) {
			var a4 = Math.max(0, i - 3), a30 = Math.max(0, i - 29);
			mom[i] = -0.691 + pdb((cs[i + 1] - cs[a4]) / (i + 1 - a4));
			st[i] = -0.691 + pdb((cs[i + 1] - cs[a30]) / (i + 1 - a30));
		}
		var r = this.rblk.view(), rms = new Float32Array(r.length); for (i = 0; i < r.length; i++) rms[i] = pdb(r[i]);
		return { step: 0.1, momentary: mom, shortTerm: st, rms: rms };
	};
	/* integrated loudness (gated), LRA, maxima */
	Analyzer.prototype.loudness = function () {
		var k = this.kblk.view(), n = k.length, i, blocks = [], st = [];
		var cs = new Float64Array(n + 1); for (i = 0; i < n; i++) cs[i + 1] = cs[i] + k[i];
		for (i = 0; i + 4 <= n; i++) blocks.push((cs[i + 4] - cs[i]) / 4);           // 400 ms, 75 % overlap
		for (i = 0; i + 30 <= n; i++) st.push((cs[i + 30] - cs[i]) / 30);           // 3 s, 100 ms hop
		var Lz = function (z) { return -0.691 + pdb(z); };
		var out = { integrated: -Infinity, range: 0, momentaryMax: -Infinity, shortTermMax: -Infinity };
		if (!blocks.length && n) { out.integrated = out.momentaryMax = Lz(cs[n] / n); return out; }
		var abs = blocks.filter(function (z) { return z > 0 && Lz(z) > -70; });
		blocks.forEach(function (z) { var l = Lz(z); if (l > out.momentaryMax) out.momentaryMax = l; });
		st.forEach(function (z) { var l = Lz(z); if (l > out.shortTermMax) out.shortTermMax = l; });
		if (abs.length) {
			var mean = abs.reduce(function (a, b) { return a + b; }, 0) / abs.length, rel = Lz(mean) - 10;
			var g = abs.filter(function (z) { return Lz(z) > rel; });
			out.integrated = Lz(g.reduce(function (a, b) { return a + b; }, 0) / g.length);
		}
		var sa = st.filter(function (z) { return z > 0 && Lz(z) > -70; });
		if (sa.length > 1) {
			var sm = Lz(sa.reduce(function (a, b) { return a + b; }, 0) / sa.length) - 20, sg = sa.filter(function (z) { return Lz(z) > sm; }).map(Lz).sort(function (a, b) { return a - b; });
			if (sg.length > 1) { out.range = Y.percentile(sg, 0.95) - Y.percentile(sg, 0.10); out.rangeLow = Y.percentile(sg, 0.10); out.rangeHigh = Y.percentile(sg, 0.95); }
		}
		return out;
	};
	/* linear-interpolated percentile of a sorted array */
	Y.percentile = function (a, p) { if (!a.length) return NaN; var x = p * (a.length - 1), i = Math.floor(x), f = x - i; return i + 1 < a.length ? a[i] + f * (a[i + 1] - a[i]) : a[i]; };

	/* everything in one object (dB values may be -Infinity for silence) */
	Analyzer.prototype.summary = function () {
		var nch = this.nch, n = this.n, c, L = this.loudness();
		var peak = Math.max.apply(null, this.peak), rmsP = 0; for (c = 0; c < nch; c++) rmsP += n ? this.sq[c] / n : 0; rmsP /= nch;
		var tp = Math.max(this.tp, peak);
		var s = {
			duration: n / this.sr, sampleRate: this.sr, channels: nch,
			integrated: L.integrated, range: L.range, rangeLow: L.rangeLow, rangeHigh: L.rangeHigh, momentaryMax: L.momentaryMax, shortTermMax: L.shortTermMax,
			samplePeak: db(peak), peakAt: this.peakAt / this.sr, truePeak: db(tp), truePeakAt: Math.max(0, this.tpAt) / this.sr,
			channelPeaks: this.peak.map(db), rms: pdb(rmsP),
			dc: this.sum.map(function (v) { return n ? v / n : 0; }),
			clips: this.clips, clipAt: this.clipAt.slice()
		};
		s.plr = s.truePeak - s.integrated;                // peak-to-loudness ratio
		s.crest = s.samplePeak - s.rms;                   // crest factor in dB
		var r = this.rblk.view(), z = this.zblk.view(), v = [], i, zero = 0;
		for (i = 0; i < r.length; i++) { if (z[i]) zero++; else v.push(r[i]); }
		v.sort(function (a, b) { return a - b; });
		var m = Math.max(1, Math.floor(v.length * 0.1)), sm = 0; for (i = 0; i < Math.min(m, v.length); i++) sm += v[i];
		s.noiseFloor = v.length ? pdb(sm / Math.min(m, v.length)) : -Infinity;
		s.digitalSilence = zero * 0.1;
		if (nch === 2 && n) {
			var dl = this.sq[0], dr = this.sq[1];
			s.correlation = dl > 0 && dr > 0 ? this.lr / Math.sqrt(dl * dr) : 0;
			s.balance = pdb(dl / n) - pdb(dr / n);           // + = left louder
			s.width = this.mid > 0 ? pdb(this.side / this.mid) : (this.side > 0 ? Infinity : -Infinity);   // side vs mid energy (dB)
			s.stereo = Y.stereoKind(s, dl / n, dr / n);
		} else s.stereo = { kind: "mono", text: "Mono (one channel)." };
		return s;
	};
	/* plain words for the stereo picture */
	Y.stereoKind = function (s, pl, pr) {
		var lq = pdb(pl), rq = pdb(pr);
		if (lq < -90 && rq < -90) return { kind: "silent", text: "Both channels are silent." };
		if (lq < -80 && rq > -80) return { kind: "oneside", text: "Only the right channel has sound: viewers with headphones hear it on one side." };
		if (rq < -80 && lq > -80) return { kind: "oneside", text: "Only the left channel has sound: viewers with headphones hear it on one side." };
		if (s.correlation < -0.3) return { kind: "phase", text: "The channels are out of phase: the sound can cancel out on a phone speaker or in mono." };
		if (s.width < -60) return { kind: "dualmono", text: "Stereo file, but both channels are the same (mono sound)." };
		if (s.correlation < 0) return { kind: "phase", text: "The channels are out of phase: the sound can cancel out on a phone speaker or in mono." };
		if (Math.abs(s.balance) > 3) return { kind: "unbalanced", text: (s.balance > 0 ? "Left" : "Right") + " is " + Math.abs(s.balance).toFixed(1) + " dB louder than the other side." };
		if (s.width < -20) return { kind: "narrow", text: "Almost mono (a narrow stereo picture)." };
		return { kind: "stereo", text: "Stereo, well balanced." };
	};

	/* ---------- silences, loud moments ---------- */
	/* rms = 100 ms RMS series in dB. -> [{a, b}] in seconds, each at least minLen long, below thrDb */
	Y.silences = function (rms, thrDb, minLen, step) {
		step = step || 0.1; var out = [], st = -1, i, n = rms.length;
		for (i = 0; i <= n; i++) {
			var q = i < n && !(rms[i] > thrDb);
			if (q && st < 0) st = i;
			else if (!q && st >= 0) { if ((i - st) * step >= minLen - 1e-9) out.push({ a: st * step, b: i * step }); st = -1; }
		}
		return out;
	};
	/* the n loudest short-term moments, at least `gap` seconds apart -> [{t, lufs}] (t = start of the 3 s window) */
	Y.loudest = function (st, n, gap, step) {
		step = step || 0.1; var idx = [], i, g = Math.round((gap || 10) / step);
		for (i = 29; i < st.length; i++) if (isFinite(st[i])) idx.push(i);
		idx.sort(function (a, b) { return st[b] - st[a]; });
		var pick = [];
		for (i = 0; i < idx.length && pick.length < n; i++) { var k = idx[i]; if (pick.every(function (p) { return Math.abs(p - k) >= g; })) pick.push(k); }
		return pick.map(function (k) { return { t: Math.max(0, (k - 29) * step), lufs: st[k] }; });
	};

	/* ---------- platform targets ---------- */
	Y.TARGETS = [
		{ id: "youtube", name: "YouTube", lufs: -14, down: true, note: "Turns loud videos down to about -14. Quieter videos are left as they are." },
		{ id: "spotify", name: "Spotify", lufs: -14, up: true, note: "Turns loud tracks down; turns quiet ones up only as far as the peaks allow (1 dB below full scale)." },
		{ id: "apple", name: "Apple Music", lufs: -16, up: true, note: "Sound Check aims at about -16." },
		{ id: "amazon", name: "Amazon Music", lufs: -14, down: true, note: "" },
		{ id: "podcast", name: "Podcasts (Apple)", lufs: -16, mix: true, note: "Apple's recommendation for podcasts: -16, peaks no higher than -1 dBTP." },
		{ id: "ebu", name: "TV, Europe (EBU R128)", lufs: -23, mix: true, note: "Broadcast target, peaks at most -1 dBTP." },
		{ id: "atsc", name: "TV, North America (ATSC A/85)", lufs: -24, mix: true, note: "Broadcast target, peaks at most -2 dBTP." }
	];
	/* -> [{...target, change (dB the platform would apply, 0 = none), diff (lufs - target)}] */
	Y.targets = function (lufs, tp) {
		return Y.TARGETS.map(function (t) {
			var diff = lufs - t.lufs, ch = 0;
			if (!isFinite(lufs)) return Object.assign({}, t, { diff: NaN, change: 0 });
			if (t.mix) ch = -diff;
			else if (diff > 0) ch = -diff;
			else if (t.up) ch = Math.max(0, Math.min(-diff, isFinite(tp) ? -1 - tp : -diff));
			return Object.assign({}, t, { diff: diff, change: Math.abs(ch) < 0.05 ? 0 : ch });
		});
	};
	/* one-line verdict for YouTube */
	Y.verdict = function (s) {
		var L = s.integrated;
		if (!isFinite(L)) return { cls: "none", head: "No sound", text: "The audio is silent." };
		if (s.clips > 0) return { cls: "clip", head: "Clipping", text: "The sound hits full scale " + s.clips + " time" + (s.clips === 1 ? "" : "s") + ": those spots are distorted." };
		if (L > -13) return { cls: "loud", head: "Louder than YouTube plays", text: "YouTube will turn it down by about " + (L + 14).toFixed(1) + " dB, so the extra loudness only costs dynamics." };
		if (L >= -15.5) return { cls: "good", head: "Right on target", text: "About -14 LUFS: what YouTube plays at. Nothing will be turned up or down much." };
		if (L >= -19) return { cls: "ok", head: "A little quiet", text: "YouTube does not turn quiet videos up, so this plays " + (-14 - L).toFixed(1) + " dB quieter than most videos." };
		return { cls: "quiet", head: "Quiet", text: "About " + (-14 - L).toFixed(0) + " dB quieter than most YouTube videos; viewers will turn their volume up. Aim for about -14 LUFS." };
	};

	/* ---------- formatting ---------- */
	Y.fmtTime = function (sec, dec) {
		if (!isFinite(sec)) sec = 0; sec = Math.max(0, sec); dec = dec || 0;
		var h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec - Math.floor(sec / 60) * 60, ss = s.toFixed(dec);
		if (+ss >= 60) { ss = (0).toFixed(dec); m++; if (m === 60) { m = 0; h++; } }
		if (+ss < 10) ss = "0" + ss;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + ss;
	};
	Y.fmtDb = function (v, dec) { return isFinite(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(dec == null ? 1 : dec) : "−∞"; };
	Y.fmtHz = function (f) { return f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1).replace(/\.0$/, "") + " kHz" : Math.round(f) + " Hz"; };
	/* CSV of the 100 ms series */
	Y.csv = function (ser) {
		var rows = ["time_s,momentary_lufs,short_term_lufs,rms_dbfs"], f = function (v) { return isFinite(v) ? v.toFixed(2) : ""; };
		for (var i = 0; i < ser.momentary.length; i++) rows.push((i * ser.step + ser.step).toFixed(1) + "," + f(ser.momentary[i]) + "," + (i >= 29 ? f(ser.shortTerm[i]) : "") + "," + f(ser.rms[i]));
		return rows.join("\n") + "\n";
	};
	/* summary as plain text (Copy) */
	Y.reportText = function (s, title) {
		var L = [];
		if (title) L.push(title);
		L.push("Length " + Y.fmtTime(s.duration) + ", " + s.sampleRate + " Hz, " + (s.channels === 2 ? "stereo" : "mono"));
		L.push("Integrated loudness " + Y.fmtDb(s.integrated) + " LUFS");
		L.push("True peak " + Y.fmtDb(s.truePeak) + " dBTP, sample peak " + Y.fmtDb(s.samplePeak) + " dBFS");
		L.push("Loudness range " + (s.range || 0).toFixed(1) + " LU, max short-term " + Y.fmtDb(s.shortTermMax) + " LUFS, max momentary " + Y.fmtDb(s.momentaryMax) + " LUFS");
		L.push("RMS " + Y.fmtDb(s.rms) + " dBFS, noise floor " + Y.fmtDb(s.noiseFloor) + " dBFS, clipped spots " + s.clips);
		L.push(s.stereo.text);
		return L.join("\n") + "\n(measured with mes.fm/youtube-audio)\n";
	};

	Y.Analyzer = Analyzer;
	root.MESYA = Y;
	if (typeof module === "object" && module.exports) module.exports = Y;
})(typeof window !== "undefined" ? window : this);

/* MES Watch -- mes.fm/watch. Pure helpers (node-testable): what a pasted link is (uses MESYA.parseLink from the YouTube Audio Analyzer),
   how the page plays it, the queue / saved / history lists, resume points and share links. */
(function (root) {
	"use strict";
	var W = {}, Y = root.MESYA || (typeof require === "function" ? require("../youtube-audio/lib.js") : null);
	W.MAX_HIST = 300; W.MAX_LIST = 500;

	/* how a link plays: yt = YouTube IFrame API, hls = 3Speak stream in our own <video>, odysee = Odysee file in our own <video>,
	   file = a direct media file, bitchute = BitChute's mp4 in our own <video>, embed = the site's own player (no speed / resume), open = can only be opened on the site */
	W.mode = function (it) {
		if (!it) return "open";
		if (it.k === "youtube") return "yt";
		if (it.k === "3speak") return "hls";
		if (it.k === "odysee") return it.id ? "odysee" : "open";
		if (it.k === "direct") return "file";
		if (it.k === "local") return "local";   // a video / sound file from this computer, in our own <video>
		if (it.k === "vimeo" && it.id && it.e) return "vimeo";   // Vimeo's player + its player.js API (speed, time)
		if (it.k === "bitchute" && it.id && !W.noBC[it.key]) return "bitchute";   // own <video> from BitChute's file (falls back to its embed)
		if (it.k === "x" && it.id && !W.noX[it.key]) return "xvid";   // own <video> from the post's video.twimg.com mp4 (falls back to X's embed)
		if (it.e) return "embed";
		return "open";
	};
	W.noX = {};    // X posts with no playable video file this session: use X's own embed
	W.noBC = {};   // BitChute videos whose file could not be found / played this session: use BitChute's own player
	W.canSpeed = function (it) { var m = W.mode(it); return m === "yt" || m === "hls" || m === "odysee" || m === "file" || m === "local" || m === "bitchute" || m === "xvid" || m === "vimeo"; };
	/* X: pick the mp4 for this screen from /api/x-media's variants (sorted by bitrate): the smallest one at least as wide
	   as the player in device pixels, capped at 1280 px wide unless the player is bigger than that (1080p files are ~10 Mbit/s) */
	W.xPick = function (variants, px) {
		var v = (variants || []).filter(function (x) { return x && x.url; });
		if (!v.length) return "";
		var need = Math.max(320, Math.min(px || 1280, 1920));
		for (var i = 0; i < v.length; i++) if (v[i].w && v[i].w >= need * 0.9) return v[i].url;
		return v[v.length - 1].url;
	};
	/* quality: the versions of a video [{w, h, br, ...}] as a list, best first, one per number of lines (the short side: an upright 720 x 1280 is 720p too) */
	W.qLines = function (w, h) { return Math.min(+w || 0, +h || 0) || +h || +w || 0; };
	W.qList = function (vs) {
		var by = {}; (vs || []).forEach(function (v) { var p = v && W.qLines(v.w, v.h); if (p && (!by[p] || (v.br || 0) > (by[p].br || 0))) by[p] = v; });
		return Object.keys(by).map(Number).sort(function (a, b) { return b - a; }).map(function (p) { var o = {}; for (var k in by[p]) o[k] = by[p][k]; o.p = p; return o; });
	};
	/* the version for a chosen number of lines: that one, else the next smaller, else the smallest. Nothing chosen = null (automatic) */
	W.qPick = function (list, p) { if (!p || !list || !list.length) return null; return list.filter(function (q) { return q.p <= p; })[0] || list[list.length - 1]; };
	W.vmSpeed = function (r) { return Math.max(0.5, Math.min(2, r)); };   // Vimeo's player: 0.5x to 2x
	W.SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
	W.ytMax = 2;   // YouTube's embed offers up to 2x; raised on ready if getAvailablePlaybackRates() offers more
	W.ytSpeed = function (r) { return Math.max(0.25, Math.min(W.ytMax, r)); };
	W.SPEED_MAX = 16;   // our own <video> (browsers allow up to 16x; Chrome mutes the sound above 4x)

	/* one link -> item {k, id, u (link to open), e (embed url), s (start s), key, t (title), th (thumbnail)} or {err} */
	W.item = function (text) {
		var L = Y.parseLink(text);
		if (!L.ok) return { err: L.reason };
		try { if (!/\./.test(new URL(L.watch).hostname)) return { err: "That is not a web link." }; } catch (e) { return { err: "That is not a web link." }; }
		var it = { k: L.kind, id: L.id || null, u: W.keepTrack ? L.watch : W.clean(L.watch), e: L.embed || null, s: L.start || 0, t: "", th: "" };
		if (L.kind === "direct") { it.id = L.watch; it.t = L.file || "Media file"; }
		it.key = W.key(it);
		if (it.k === "youtube") it.th = "https://i.ytimg.com/vi/" + it.id + "/mqdefault.jpg";
		return it;
	};
	/* tracking codes the sites add to shared links (who shared it, from which app): dropped unless W.keepTrack is set.
	   Only known names are removed, so a signed file link keeps everything it needs. */
	W.keepTrack = false;
	var TRACK = /^(utm_[a-z_]+|si|fbclid|gclid|gbraid|wbraid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|yclid|twclid|ttclid|_hsenc|_hsmi|mkt_tok|ref_src|ref_url|share_id|feature|pp|ab_channel|embeds_referring_euri|embeds_referring_origin|source_ve_path)$/i;
	var TRACK_HOST = { "x.com": /^(s|t)$/, "twitter.com": /^(s|t)$/, "odysee.com": /^(r|src)$/, "rumble.com": /^(pub|e9s|mref|mc)$/, "bitchute.com": /^(list|randomize)$/, "3speak.tv": /^(ref)$/ };
	W.clean = function (u) {
		var x; try { x = new URL(u); } catch (e) { return u; }
		var host = x.hostname.replace(/^(www|m|mobile)\./, ""), extra = TRACK_HOST[host], ks = [];
		x.searchParams.forEach(function (v, k) { if (TRACK.test(k) || (extra && extra.test(k))) ks.push(k); });
		if (!ks.length) return u;
		ks.forEach(function (k) { x.searchParams.delete(k); });
		return x.toString().replace(/\?(#|$)/, "$1");
	};
	W.key = function (it) { return it.k + ":" + (it.id || it.u); };
	/* text with any number of links (lines, spaces, commas) -> {items, errors}; duplicates dropped */
	W.parseMany = function (text) {
		var parts = String(text || "").split(/[\s,]+/).filter(function (x) { return /[./]/.test(x) || /^@[A-Za-z0-9._-]{3,30}$/.test(x); }), seen = {}, items = [], errors = [], lists = [];
		var chans = [];
		parts.forEach(function (p) {
			var ch = W.channelRef(p); if (ch) { if (chans.indexOf(ch) < 0) chans.push(ch); return; }
			var pl = W.playlistId(p);
			if (pl && lists.indexOf(pl) < 0) lists.push(pl);
			if (pl && !/[?&]v=|youtu\.be\/[\w-]{6}/.test(p)) return;   // a playlist page: its videos come from YouTube later
			var it = W.item(p); if (it.err) { errors.push({ text: p, reason: it.err }); return; } if (seen[it.key]) return; seen[it.key] = 1; items.push(it);
		});
		return { items: items, errors: errors, playlists: lists, channels: chans };
	};
	/* a YouTube channel in a link or as @handle -> the key /api/yt-latest takes ("@name" or "UC..."), else "" */
	W.channelRef = function (text) {
		var t = String(text || "").trim(), m;
		if ((m = /^@([A-Za-z0-9._-]{3,30})$/.exec(t))) return "@" + m[1];
		if (!/^(https?:\/\/)?([\w-]+\.)?youtube\.com\//i.test(t)) return "";
		if ((m = /youtube\.com\/@([A-Za-z0-9._-]{3,30})(?:[\/?#]|$)/i.exec(t))) return "@" + m[1];
		if ((m = /youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})(?:[\/?#]|$)/i.exec(t))) return m[1];
		return "";
	};
	/* YouTube playlist id in a link (list=PL..., OLAK..., UU...), or "" (radio mixes RD... are endless, so left out) */
	W.playlistId = function (text) {
		var t = String(text || ""); if (!/^(https?:\/\/)?([\w-]+\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(t)) return "";
		var m = /[?&#]list=([A-Za-z0-9_-]{10,64})/.exec(t);
		if (!m || /^RD/.test(m[1])) return "";
		return m[1];
	};
	/* ---------- YouTube Data API answers (signed in with Google: the person's own playlists) ---------- */
	/* a playlistItems entry -> a list item (pv = private: YouTube never plays those on other sites; ul = unlisted), or null for a deleted video */
	W.ytFromApi = function (pi) {
		if (!pi) return null;
		var sn = pi.snippet || {}, vid = (pi.contentDetails && pi.contentDetails.videoId) || (sn.resourceId && sn.resourceId.videoId) || "";
		if (!/^[\w-]{11}$/.test(vid)) return null;
		var ps = (pi.status && pi.status.privacyStatus) || "", title = String(sn.title || "");
		if (title === "Deleted video" || ps === "privacyStatusUnspecified") return null;
		var it = W.item("https://www.youtube.com/watch?v=" + vid); if (it.err) return null;
		if (title && title !== "Private video") it.t = title.slice(0, 200);
		var th = sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails.high || sn.thumbnails["default"]);
		if (th && /^https:\/\//.test(th.url || "")) it.th = th.url;
		if (ps === "private" || title === "Private video") it.pv = 1; else if (ps === "unlisted") it.ul = 1;
		return it;
	};
	/* a playlists answer -> [{id, name, n, privacy, th}] */
	W.ytListsFromApi = function (j) {
		return ((j && j.items) || []).map(function (p) {
			var sn = p.snippet || {}, th = sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails["default"]);
			return { id: p.id, name: String(sn.title || "Playlist").slice(0, 80), n: (p.contentDetails && p.contentDetails.itemCount) || 0, privacy: (p.status && p.status.privacyStatus) || "", th: (th && th.url) || "" };
		}).filter(function (p) { return /^[A-Za-z0-9_-]{10,64}$/.test(p.id || ""); });
	};
	/* a Google API error answer -> a plain sentence */
	W.ytApiError = function (status, j) {
		var e = (j && j.error) || {}, r = ((e.errors && e.errors[0]) || {}).reason || (e.details && e.details[0] && e.details[0].reason) || e.status || "";
		if (status === 401) return "Google asks you to sign in again.";
		if (/accessNotConfigured|SERVICE_DISABLED/i.test(r) || /has not been used|is disabled/i.test(e.message || "")) return "YouTube's API is not switched on for mes.fm yet.";
		if (/quota/i.test(r)) return "YouTube's daily limit for mes.fm is used up. Try again tomorrow.";
		if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(r)) return "Google did not give access to your YouTube account. Sign in again and tick the YouTube box.";
		if (/playlistNotFound|notFound/i.test(r)) return "YouTube could not find that playlist.";
		if (/youtubeSignupRequired|channelNotFound/i.test(r)) return "This Google account has no YouTube channel yet.";
		return "YouTube did not answer" + (status ? " (" + status + ")" : "") + ".";
	};
	/* ---------- my own named lists ---------- */
	W.newList = function (name, items, now) { return { id: "l" + (now || Date.now()).toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: String(name || "My list").slice(0, 80), items: (items || []).slice(0, W.MAX_LIST) }; };
	W.findList = function (lists, id) { for (var i = 0; i < lists.length; i++) if (lists[i].id === id) return lists[i]; return null; };
	/* zoom: clamp scale 1..4 and keep the picture covering the box (no empty edges while zoomed in) */
	W.clampZoom = function (z, w, h) {
		var k = Math.max(1, Math.min(4, +z.k || 1)), mx = (k - 1) * w / 2, my = (k - 1) * h / 2;
		return { k: k, x: Math.max(-mx, Math.min(mx, +z.x || 0)), y: Math.max(-my, Math.min(my, +z.y || 0)) };
	};
	/* scale that makes a 16:9 picture fill a w x h box (crops the sides or top / bottom) */
	W.fillZoom = function (w, h, ar) { ar = ar || 16 / 9; if (!w || !h) return 1; var box = w / h; return Math.round(Math.max(box / ar, ar / box) * 100) / 100; };
	/* ---------- files from this computer ---------- */
	// a file is known by its name, size and date, so the same file dropped again later finds its resume point
	W.MEDIA_EXT = /\.(mp4|m4v|mov|webm|mkv|ogv|ogg|mp3|m4a|aac|wav|flac|opus|oga|3gp|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i;
	W.isMediaFile = function (name, type) { return /^(video|audio)\//.test(type || "") || W.MEDIA_EXT.test(name || ""); };
	W.localItem = function (f) {
		var it = { k: "local", id: String(f.name) + "|" + (f.size || 0) + "|" + (f.lastModified || 0), u: "", e: null, s: 0, t: String(f.name || "Video file"), th: "", sz: f.size || 0 };
		it.key = W.key(it); return it;
	};
	W.isLocal = function (it) { return !!it && it.k === "local"; };
	W.size = function (b) { b = +b || 0; return b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e6 ? Math.round(b / 1e6) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB"; };
	W.siteName = function (it) { if (it && it.k === "local") return "On this computer"; return (Y.SITES && Y.SITES[it.k]) || "Video"; };
	W.label = function (it) { if (it.t) return it.t; if (it.k === "youtube") return "YouTube video " + it.id; if (it.id) return W.siteName(it) + ": " + it.id; try { var u = new URL(it.u); return W.siteName(it) + " link: " + u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? u.pathname.slice(0, 40) : ""); } catch (e) { return it.u; } };

	/* ---------- lists (plain arrays of items, newest / first wins) ---------- */
	W.add = function (list, items, atFront) {
		var keys = {}; list.forEach(function (x) { keys[x.key] = 1; });
		var fresh = items.filter(function (x) { if (keys[x.key]) return false; keys[x.key] = 1; return true; });
		var out = atFront ? fresh.concat(list) : list.concat(fresh);
		return out.slice(0, W.MAX_LIST);
	};
	/* "Play next" (2026-12-09): put items right after the one playing (curKey), moving any already in the list there; the playing one stays put */
	W.addNext = function (list, items, curKey) {
		var keys = {}, fresh = items.filter(function (x) { if (!x || x.key === curKey || keys[x.key]) return false; keys[x.key] = 1; return true; });
		var rest = list.filter(function (x) { return !keys[x.key]; }), at = curKey ? W.indexOf(rest, curKey) + 1 : 0;
		return rest.slice(0, at).concat(fresh, rest.slice(at)).slice(0, W.MAX_LIST);
	};
	/* the keys between two picked rows (Shift-click), in the order shown */
	W.rangeKeys = function (keys, a, b) { var i = keys.indexOf(a), j = keys.indexOf(b); if (i < 0 || j < 0) return b ? [b] : []; return keys.slice(Math.min(i, j), Math.max(i, j) + 1); };
	W.remove = function (list, key) { return list.filter(function (x) { return x.key !== key; }); };
	W.move = function (list, from, to) {
		var a = list.slice(); if (from < 0 || from >= a.length) return a;
		to = Math.max(0, Math.min(a.length - 1, to)); var x = a.splice(from, 1)[0]; a.splice(to, 0, x); return a;
	};
	W.indexOf = function (list, key) { for (var i = 0; i < list.length; i++) if (list[i].key === key) return i; return -1; };

	/* ---------- history + resume ---------- */
	W.touch = function (hist, it, pos, dur, now) {
		var h = W.remove(hist, it.key), rec = {}; for (var k in it) rec[k] = it[k];
		rec.pos = Math.max(0, +pos || 0); rec.dur = Math.max(0, +dur || 0); rec.at = now || Date.now();
		if (W.done(rec)) rec.pos = rec.dur;
		h.unshift(rec); return h.slice(0, W.MAX_HIST);
	};
	W.done = function (r) { return r.dur > 0 && (r.dur - r.pos < Math.max(15, r.dur * 0.04)); };
	/* where to start: the link's own ?t= wins, else the saved spot (only when it is worth it), else 0 */
	W.resumeAt = function (it, rec) {
		if (it.s) return it.s;
		if (!rec || !rec.pos || rec.pos < 20 || W.done(rec)) return 0;
		return Math.floor(rec.pos - 3);
	};
	W.pct = function (r) { return r && r.dur ? Math.max(0, Math.min(100, r.pos / r.dur * 100)) : 0; };

	/* ---------- share links ---------- */
	W.shareUrl = function (base, items, at, name) {
		var u = items.filter(function (x) { return x.k !== "local" && x.u; }).map(function (x) { return x.u; });
		var q = u.length === 1 && !name ? "v=" + encodeURIComponent(u[0]) + (at ? "&t=" + Math.floor(at) : "") : "l=" + u.map(encodeURIComponent).join("|");
		return base + "?" + q + (name ? "&n=" + encodeURIComponent(String(name).slice(0, 80)) : "");
	};
	/* query string -> {links: [...], t} */
	W.fromQuery = function (search) {
		var q = new URLSearchParams(String(search || "").replace(/^\?/, "")), links = [];
		if (q.get("v")) links.push(q.get("v"));
		if (q.get("l")) q.get("l").split("|").forEach(function (x) { if (x) links.push(x); });
		return { links: links, t: Math.max(0, parseInt(q.get("t") || "0", 10) || 0), name: (q.get("n") || "").slice(0, 80) };
	};
	/* the same video at a time: the site's own link with ?t= where the site has one */
	W.atTime = function (it, t) {
		t = Math.floor(t || 0);
		if (it.k === "youtube") return "https://www.youtube.com/watch?v=" + it.id + (t ? "&t=" + t + "s" : "");
		return it.u;
	};
	W.fmt = function (s) {
		s = Math.max(0, Math.floor(+s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x;
	};
	W.ago = function (ms, now) {
		var d = Math.max(0, ((now || Date.now()) - ms) / 1000);
		if (d < 60) return "just now"; if (d < 3600) return Math.floor(d / 60) + " min ago"; if (d < 86400) return Math.floor(d / 3600) + " h ago";
		var n = Math.floor(d / 86400); return n === 1 ? "yesterday" : n + " days ago";
	};
	/* ---------- sync (own cloud file) + Hive backup ---------- */
	// what is shared between devices: the lists, not per-device settings (speed, zoom, ticks) or the playing position in Up next
	var IT = ["k", "id", "u", "e", "s", "t", "th", "key"];
	function slim(it, extra) { var o = {}; IT.concat(extra || []).forEach(function (f) { if (it[f] != null && it[f] !== "") o[f] = it[f]; }); return o; }
	function web(L) { return (L || []).filter(function (x) { return x && x.k !== "local"; }); }
	W.snap = function (S, withHist) {
		var o = { v: 1, q: web(S.q).map(function (x) { return slim(x); }), saved: web(S.saved).map(function (x) { return slim(x); }),
			lists: (S.lists || []).map(function (l) { var r = { id: l.id, name: l.name, items: web(l.items).map(function (x) { return slim(x); }) }; if (l.src) r.src = l.src; return r; }),
			chans: (S.chans || []).map(function (c) { return { k: c.k, n: c.n || "" }; }) };
		if (withHist) o.hist = web(S.hist).map(function (x) { return slim(x, ["pos", "dur", "at"]); });
		return o;
	};
	W.snapCount = function (d) { d = d || {}; var n = (d.q || []).length + (d.saved || []).length + (d.chans || []).length; (d.lists || []).forEach(function (l) { n += (l.items || []).length; }); return n; };
	function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
	function idx(list, kf) { var m = {}; (list || []).forEach(function (x) { m[kf(x)] = x; }); return m; }
	// three-way merge of a keyed list: an item deleted on one side stays deleted, new items from both sides are kept,
	// the other side's order wins and this side's new items are put back after the item they followed here
	W.merge3List = function (base, mine, theirs, kf, pick) {
		base = base || []; mine = mine || []; theirs = theirs || [];
		if (same(mine, base)) return theirs.slice(); if (same(theirs, base)) return mine.slice();
		var b = idx(base, kf), m = idx(mine, kf), t = idx(theirs, kf), out = [], seen = {};
		theirs.forEach(function (x) { var k = kf(x); if (b[k] && !m[k]) return; out.push(m[k] && pick ? pick(m[k], x, b[k]) : m[k] || x); seen[k] = 1; });
		var prev = null;
		mine.forEach(function (x) {
			var k = kf(x);
			if (!seen[k] && !(b[k] && !t[k])) {
				var at = 0; if (prev != null) { for (var i = 0; i < out.length; i++) if (kf(out[i]) === prev) { at = i + 1; break; } }
				out.splice(at, 0, x); seen[k] = 1;
			}
			if (seen[k]) prev = k;
		});
		return out;
	};
	function itemPick(m, t) { var o = {}; for (var f in t) o[f] = t[f]; for (var g in m) if (m[g] != null && m[g] !== "") o[g] = m[g]; return o; }
	function key(x) { return x.key; }
	W.merge3 = function (base, mine, theirs) {
		base = base || {}; mine = mine || {}; theirs = theirs || {};
		var out = { v: 1 };
		out.q = W.merge3List(base.q, mine.q, theirs.q, key, itemPick);
		out.saved = W.merge3List(base.saved, mine.saved, theirs.saved, key, itemPick);
		out.chans = W.merge3List(base.chans, mine.chans, theirs.chans, function (c) { return c.k; }, function (m, t) { return { k: m.k, n: m.n || t.n || "" }; });
		var bl = idx(base.lists, function (l) { return l.id; });
		out.lists = W.merge3List(base.lists, mine.lists, theirs.lists, function (l) { return l.id; }, function (m, t, b) {
			var r = { id: m.id, name: b && m.name !== b.name ? m.name : t.name, items: W.merge3List(b ? b.items : [], m.items, t.items, key, itemPick) };
			if (m.src || t.src) r.src = m.src || t.src; return r;
		});
		if (mine.hist || theirs.hist) {
			var bh = idx(base.hist, key), mh = idx(mine.hist, key), th = idx(theirs.hist, key), h = [], ks = {};
			(mine.hist || []).concat(theirs.hist || []).forEach(function (x) { ks[x.key] = 1; });
			Object.keys(ks).forEach(function (k) {
				var a = mh[k], c = th[k], b0 = bh[k];
				if (b0 && (!a || !c)) { var left = a || c; if (!left || (left.at || 0) <= (b0.at || 0)) return; }   // removed on one side, untouched on the other
				h.push(!a ? c : !c ? a : (a.at || 0) >= (c.at || 0) ? a : c);
			});
			h.sort(function (x, y) { return (y.at || 0) - (x.at || 0); });
			out.hist = h.slice(0, W.MAX_HIST);
		}
		void bl; return out;
	};
	// a Hive backup loaded with "Add to mine": everything new is added, nothing of mine is removed
	W.mergeAdd = function (mine, other) {
		var r = W.merge3({ q: [], saved: [], lists: [], chans: [] }, mine, other), added = W.snapCount(r) - W.snapCount(mine);
		r.hist = mine.hist; return { data: r, added: Math.max(0, added) };
	};
	/* ---------- what goes into the cloud file / Hive backup (chosen per device) ----------
	   sel = {q, saved, chans, hist: false = left out; off: {listId: 1} = playlists left out}; anything not named is included */
	var PARTS = ["q", "saved", "chans", "hist"];
	W.selOn = function (sel, part) { return !sel || sel[part] !== false; };
	W.listOn = function (sel, id) { return !(sel && sel.off && sel.off[id]); };
	W.partial = function (sel) { return !!sel && (PARTS.some(function (p) { return sel[p] === false; }) || Object.keys(sel.off || {}).length > 0); };
	/* the snapshot with the left-out parts removed (a Hive backup); part: 1 marks it as not everything */
	W.pick = function (snap, sel) {
		if (!W.partial(sel)) return snap;
		var o = { v: snap.v || 1, part: 1 };
		PARTS.forEach(function (p) { if (snap[p] && W.selOn(sel, p)) o[p] = snap[p]; });
		o.lists = (snap.lists || []).filter(function (l) { return W.listOn(sel, l.id); });
		return o;
	};
	/* target with its left-out parts taken from source instead (missing in source = dropped): sync merges only what is chosen,
	   so the other device's copy of a left-out list is never touched, and this device's copy is never replaced */
	W.mask = function (target, source, sel) {
		if (!W.partial(sel)) return target;
		source = source || {}; var o = {}; for (var k in target) o[k] = target[k]; delete o.part;
		PARTS.forEach(function (p) { if (!W.selOn(sel, p)) { if (source[p]) o[p] = source[p]; else delete o[p]; } });
		var src = idx(source.lists, function (l) { return l.id; }), out = [], seen = {};
		(target.lists || []).forEach(function (l) { if (W.listOn(sel, l.id)) out.push(l); else if (src[l.id]) { out.push(src[l.id]); } seen[l.id] = 1; });
		(source.lists || []).forEach(function (l) { if (!seen[l.id] && !W.listOn(sel, l.id)) out.push(l); });
		o.lists = out; return o;
	};
	/* "Replace" with a backup that is only part of everything: what it doesn't carry stays as it is here */
	W.replaceWith = function (mine, backup) {
		var o = {}; for (var k in mine) o[k] = mine[k];
		["q", "saved", "chans"].forEach(function (p) { if (backup[p]) o[p] = backup[p]; });
		var have = idx(backup.lists, function (l) { return l.id; });
		o.lists = (backup.lists || []).concat(backup.part ? (mine.lists || []).filter(function (l) { return !have[l.id]; }) : []);
		return o;
	};
	W.fileText = function (data, dev) { return JSON.stringify({ app: "mes-watch", v: 1, saved: new Date().toISOString(), dev: dev || "", data: data }); };
	W.readFile = function (text) {
		if (!text || !String(text).trim()) return null;
		var j = JSON.parse(text);
		if (j && j.app === "mes-watch" && j.data) return j.data;
		if (j && (j.q || j.saved || j.lists)) return j;
		throw new Error("That file is not a MES Watch file.");
	};
	/* 3Speak's embed API gives the uploaded FILE name as the title for newer uploads ("CahlenLee_20261118_PlasmaMachineBasics.mp4");
	   the real title is the Hive post's. isFileName = a title that is just a file name. */
	W.isFileName = function (t) { return !t || /\.(mp4|m4v|mov|mkv|webm|avi|wmv|flv|mpe?g|3gp|ts|m3u8)$/i.test(String(t).trim()); };

	/* captions: SRT or WebVTT text -> [{s, e, t}] (seconds; t keeps line breaks, tags removed), sorted */
	W.parseSubs = function (text) {
		var out = [], blocks = String(text || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
		function sec(x) { var m = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/.exec(x); if (!m) return NaN; return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+(m[4] + "00").slice(0, 3)) / 1000; }
		blocks.forEach(function (b) {
			var lines = b.split("\n"), i = 0;
			while (i < lines.length && lines[i].indexOf("-->") < 0) i++;
			if (i >= lines.length) return;
			var p = lines[i].split("-->"), s = sec(p[0]), e = sec(p[1] || "");
			var t = lines.slice(i + 1).join("\n").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").trim();
			if (isFinite(s) && isFinite(e) && e > s && t) out.push({ s: s, e: e, t: t });
		});
		return out.sort(function (a, b) { return a.s - b.s; });
	};
	// the caption showing at time x (cues are short and sorted: binary search, then step back for overlaps)
	W.cueAt = function (cues, x) {
		var lo = 0, hi = cues.length - 1;
		while (lo <= hi) { var m = (lo + hi) >> 1; if (cues[m].s <= x) lo = m + 1; else hi = m - 1; }
		for (var k = hi, out = []; k >= 0 && k > hi - 4; k--) if (x >= cues[k].s && x < cues[k].e) out.unshift(cues[k].t);
		return out.join("\n");
	};
	/* where the caption box sits: y = % from the top of the picture to the box's centre (8..92), x = % from the left (10..90).
	   Presets: bottom 86, middle 50, top 12. */
	W.CAP_Y = { top: 12, middle: 50, bottom: 86 };
	/* the time-left pill: a saved place {x, y} = % of the free room (0 = left / top edge, 100 = right / bottom), or null = its corner */
	W.pillPlace = function (p) {
		if (!p || typeof p !== 'object' || !isFinite(p.x) || !isFinite(p.y) || p.x === null || p.y === null) return null;
		return { x: Math.max(0, Math.min(100, +p.x)), y: Math.max(0, Math.min(100, +p.y)) };
	};
	/* may our buttons on the picture go away now? on = there is a picture a tap can wake them on, still = ms since the last touch,
	   busy = dragging, zooming, or the mouse on the bar. A menu that is open counts as a touch */
	W.CALM = 3000;
	W.calm = function (o) { return !!(o.on && o.playing && !o.busy && o.still >= W.CALM); };
	W.pillPct = function (left, top, roomW, roomH) {
		var f = function (v, r) { return r > 0 ? Math.round(Math.max(0, Math.min(100, v / r * 100)) * 10) / 10 : 0; };
		return { x: f(left, roomW), y: f(top, roomH) };
	};
	W.capPlace = function (c) {
		c = c || {}; var y = +c.y, x = +c.x;
		return { y: isFinite(y) ? Math.max(8, Math.min(92, y)) : 86, x: isFinite(x) ? Math.max(10, Math.min(90, x)) : 50, sz: /^(s|m|l|xl)$/.test(c.sz) ? c.sz : "m" };
	};
	W.capName = function (y) { var k = Object.keys(W.CAP_Y).filter(function (n) { return Math.abs(W.CAP_Y[n] - y) < 1.5; })[0]; return k || "custom"; };

	root.MESWatch = W;
	if (typeof module !== "undefined" && module.exports) module.exports = W;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Watch: ☁ Sync & backup (window.WTSync(api), called once by app.js).
   1. Sync = ONE file, mes-watch.json, kept up to date in the person's own cloud, written by the browser (never through mes.fm):
      a file on this computer (File System Access: e.g. inside the OneDrive / Dropbox / Google Drive / iCloud folder, whose desktop app
      uploads it) or the Dropbox / OneDrive / Google Drive account itself, through /main_js/cloud-files.js (MESCloud.providers), so it
      uses Copy Text's app registrations AND its saved sign-in (connect once, works on both pages). Files live in the app folder,
      sub-folder Documents (Google: the hidden app-data space). Every sync reads the file, three-way merges it with what this browser
      has (MESWatch.merge3: the last synced copy is the base, so a delete on one device stays deleted) and writes it back with the
      version it read; a write that lost the race (another device wrote first) reads again and retries. Lists, playlists, channels
      and history (with where you stopped) are synced; per-device settings (speed, zoom, ticks) are not.
   2. Hive backup = MESHiveStore (custom_json "mes_store", app "watch", name "lists"): lists, playlists and channels, NOT history
      (it changes every few seconds). Encrypted to the person's own memo key by default. Restore = Add to mine / Replace.
   State: localStorage "mes-watch:v1:sync" = {p, ref (cloud file id), name, ver, base, at, err, code}; the file handle (this computer)
   in IndexedDB "mes-watch" / "kv" / "file"; Hive encrypt choice "mes-watch:v1:hiveenc". */
(function () {
	"use strict";
	window.WTSync = function (api) {
		var W = window.MESWatch, $ = function (id) { return document.getElementById(id); }, esc = api.esc, toast = api.toast;
		var SK = "mes-watch:v1:sync", FNAME = "mes-watch.json", ENC = "mes-watch:v1:hiveenc";
		var NAMES = { file: "a file on this computer", dropbox: "Dropbox", onedrive: "OneDrive", gdrive: "Google Drive" };
		function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
		var st = ls(SK) || null, busy = false, again = false, timer = 0, handle = null, P = function () { return window.MESCloud && window.MESCloud.providers; };
		function keep() { ls(SK, st); }
		function dev() { var u = navigator.userAgent; return /iPhone|iPad/.test(u) ? "iPhone / iPad" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "browser"; }

		/* ---------- IndexedDB for the file handle ---------- */
		var dbp = null;
		function db() { return dbp || (dbp = new Promise(function (res, rej) { var q = indexedDB.open("mes-watch", 1); q.onupgradeneeded = function () { q.result.createObjectStore("kv"); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; })); }
		function kv(op, k, v) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("kv", op === "get" ? "readonly" : "readwrite"), s = t.objectStore("kv"), q = op === "get" ? s.get(k) : op === "del" ? s.delete(k) : s.put(v, k); q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }); }

		/* ---------- one sync round ---------- */
		function ref() { return st.p === "file" ? handle : st.ref; }
		function round(ask, tries) {
			tries = tries || 0;
			var prov = P()[st.p], full = W.snap(api.S, true), sel = api.S.bk, local = full;
			if (st.p === "file" && !handle) return Promise.reject(Object.assign(new Error("Open the file again."), { code: "perm" }));
			return prov.read(ref(), ask).then(function (r) {
				var text = new TextDecoder().decode(r.bytes), remote = W.readFile(text);
				local = remote ? W.mask(full, remote, sel) : W.pick(full, sel); delete local.part;   // left-out parts: the other copy is never touched
				var merged = remote ? W.merge3(st.base || (remote ? { q: [], saved: [], lists: [], chans: [], hist: [] } : null), local, remote) : local;
				var write = !remote || JSON.stringify(merged) !== JSON.stringify(remote);
				var done = function (ver) { st.ver = ver; st.base = merged; st.at = Date.now(); st.err = ""; st.code = ""; keep(); var back = W.mask(merged, full, sel); if (JSON.stringify(back) !== JSON.stringify(full)) api.apply(back); paint(); };
				if (!write) { done(r.ver); return; }
				var bytes = new TextEncoder().encode(W.fileText(merged, dev()));
				return prov.write(ref(), st.name || FNAME, bytes, r.ver, ask).then(function (w) { if (w && w.ref && st.p !== "file") st.ref = w.ref; done(w.ver); }, function (e) {
					if (e && e.code === "conflict" && tries < 3) return round(ask, tries + 1);   // another device wrote first: read again
					throw e;
				});
			});
		}
		function sync(ask) {
			if (!st || !st.p) return Promise.resolve();
			if (busy) { again = true; return Promise.resolve(); }
			busy = true; paint();
			return round(ask).catch(function (e) {
				st.code = e && e.code || "other"; st.err = e && e.message || String(e); keep();
			}).then(function () { busy = false; paint(); if (again) { again = false; later(1500); } });
		}
		function later(ms) { clearTimeout(timer); timer = setTimeout(function () { if (!document.hidden) sync(false); }, ms); }
		var lastSig = "";
		api.onSave(function () {
			if (!st || !st.p) return;
			var sig = JSON.stringify(W.snap(api.S, false));   // lists changed: soon; only history / resume points moved: with the minute check
			if (sig !== lastSig) { lastSig = sig; later(4000); }
		});
		document.addEventListener("visibilitychange", function () { if (!document.hidden && st && st.p) later(800); });
		window.addEventListener("focus", function () { if (st && st.p) later(800); });
		setInterval(function () { if (st && st.p && !document.hidden) sync(false); }, 60000);
		window.addEventListener("pagehide", function () { if (st && st.p && st.p !== "file") sync(false); });

		/* ---------- connecting ---------- */
		function start(p, h, r, name) {
			st = { p: p, ref: r || null, name: name || FNAME, ver: "", base: null, at: 0, err: "", code: "" }; handle = h || null; keep(); lastSig = JSON.stringify(W.snap(api.S, false));
			return sync(true).then(function () { if (!st.err) toast("Syncing with " + NAMES[p]); });
		}
		function connectCloud(p) {
			var prov = P()[p], go = function () {
				msg("Looking for " + FNAME + " in " + NAMES[p] + "…");
				var WDIR = p === "dropbox" ? "Watch" : "MES Apps/Watch";
				return prov.list(WDIR).then(function (files) {
					var f = files.filter(function (x) { return x.name === FNAME; })[0];
					if (f) return start(p, null, f.ref, f.name);
					// no file yet: write this browser's lists as the first copy
					var first = W.pick(W.snap(api.S, true), api.S.bk); delete first.part;
					return prov.write(null, FNAME, new TextEncoder().encode(W.fileText(first, dev())), "", false, WDIR).then(function (w) {
						st = { p: p, ref: w.ref, name: w.name || FNAME, ver: w.ver, base: first, at: Date.now(), err: "", code: "" }; keep(); paint(); toast("Syncing with " + NAMES[p]);
					});
				}).then(function () { msg(""); }, function (e) { msg(e.message || String(e), "err"); });
			};
			if (window.MESCloud.signedIn(p)) return go();
			var c = prov.connect();   // opens the sign-in pop-up inside this click
			msg("Sign in to " + NAMES[p] + " in the window that opened…");
			return c.then(go, function (e) { msg(e.message || String(e), "err"); });
		}
		// existing = open the sync file itself; else pick the FOLDER and find or make the file in it. Never a Save window: Chrome empties
		// an existing file as soon as it is picked there, so choosing another computer's sync file wiped its lists.
		function connectFile(existing) {
			if (!window.showDirectoryPicker) { msg("This browser can't keep a file up to date (Chrome, Edge and Opera on a computer can; Brave after switching on brave://flags/#file-system-access-api). Use Dropbox, OneDrive or Google Drive instead.", "err"); return; }
			(existing ? window.showOpenFilePicker({ types: [{ description: "MES Watch lists", accept: { "application/json": [".json"] } }], multiple: false }).then(function (a) { return a[0]; })
				: window.showDirectoryPicker({ id: "mes-sync", mode: "readwrite" }).then(function (d) { return d.getFileHandle(FNAME, { create: true }); })).then(function (h) {
				return h.requestPermission ? h.requestPermission({ mode: "readwrite" }).then(function (s) { if (s !== "granted") throw new Error("The browser was not allowed to write to " + h.name + "."); return h; }) : h;
			}).then(function (h) {
				return kv("put", "file", h).catch(function () {}).then(function () { return start("file", h, null, h.name); });
			}, function (e) { if (e && e.name !== "AbortError") msg(e.message, "err"); });
		}
		function stop() {
			if (!confirm("Stop syncing in this browser? The file stays where it is, and nothing here is deleted.")) return;
			st = null; keep(); handle = null; kv("del", "file").catch(function () {}); paint();
		}

		/* ---------- panel ---------- */
		function msg(t, cls) { var m = $("wt-sync-msg"); if (m) { m.textContent = t || ""; m.className = "wt-smsg" + (cls ? " is-" + cls : ""); } }
		function paint() {
			var b = $("wt-syncbtn"), s = $("wt-sync-state"), acts = $("wt-sync-acts");
			if (!b) return;
			if (!st || !st.p) {
				b.textContent = "☁ Sync & backup";
				s.innerHTML = "Not syncing yet. Pick where to keep your lists, and they stay the same on every computer and phone where you pick the same place.";
				var pr = P() || {};
				acts.innerHTML = (window.showDirectoryPicker ? '<button type="button" class="tu-btn" data-s="file" title="Pick your OneDrive, Dropbox or iCloud folder: the lists file there is used, or made if there is none">📁 A folder on this computer</button><button type="button" class="tu-btn tu-btn--ghost" data-s="fopen">Open an existing sync file</button>' : "") +
					["dropbox", "onedrive", "gdrive"].filter(function (p) { return pr[p] && pr[p].ok(); }).map(function (p) { return '<button type="button" class="tu-btn" data-s="' + p + '">' + NAMES[p] + (window.MESCloud.signedIn(p) ? " ✓" : "") + "</button>"; }).join("");
				if (!window.MESCloud) acts.innerHTML = '<p class="wt-smsg is-err">The sync script did not load (blocked or offline). Reload to try again.</p>';
				return;
			}
			var where = st.p === "file" ? (st.name || FNAME) + " (on this computer)" : NAMES[st.p] + " → MES app folder → Documents → " + FNAME;
			var line = busy ? "⟳ Syncing…" : st.code === "perm" ? "⚠ The browser needs your OK to keep using the file." : st.code === "auth" ? "⚠ " + NAMES[st.p] + " needs you to sign in again." :
				st.code ? "⚠ Can't sync right now: " + (st.err || "") : st.at ? "✓ Synced " + W.ago(st.at) : "Not synced yet";
			b.textContent = "☁ " + (st.code ? "Sync ⚠" : "Synced ✓");
			s.innerHTML = "<b>" + esc(line) + "</b><br><span class=\"wt-ssmall\">Where: " + esc(where) + "</span>";
			acts.innerHTML = (st.code === "perm" ? '<button type="button" class="tu-btn tu-btn--primary" data-s="allow">Allow</button>' : "") +
				(st.code === "auth" ? '<button type="button" class="tu-btn tu-btn--primary" data-s="relog">Sign in again</button>' : "") +
				'<button type="button" class="tu-btn" data-s="now"' + (busy ? " disabled" : "") + ">Sync now</button>" +
				'<button type="button" class="tu-btn tu-btn--ghost" data-s="stop">Stop syncing</button>';
		}
		/* ---------- what to back up (both the cloud file and Hive) ---------- */
		function paintSel() {
			var box = $("wt-bkrows"); if (!box) return;
			var S = api.S, sel = S.bk || {}, row = function (key, label, n, on, note) {
				return '<label class="wt-check wt-bkrow"><input type="checkbox" data-bk="' + esc(key) + '"' + (on ? " checked" : "") + "> " + esc(label) + ' <small>' + n + "</small>" + (note ? ' <em class="wt-ssmall">' + esc(note) + "</em>" : "") + "</label>";
			};
			box.innerHTML = '<div class="wt-bkgrp">' + row("q", "Up next", S.q.length, W.selOn(sel, "q")) + row("saved", "Saved", S.saved.length, W.selOn(sel, "saved")) +
				row("chans", "My channels", S.chans.length, W.selOn(sel, "chans")) + row("hist", "History and where I stopped", S.hist.length, W.selOn(sel, "hist"), "(cloud sync only)") + "</div>" +
				(S.lists.length ? '<div class="wt-bkgrp"><b>Playlists</b>' + S.lists.map(function (l) { return row("l:" + l.id, l.name, l.items.length, W.listOn(sel, l.id)); }).join("") + "</div>" : '<p class="wt-ssmall">No playlists yet.</p>') +
				'<div class="wt-sacts"><button type="button" class="tu-btn tu-btn--ghost" data-bkall="1">Tick all</button><button type="button" class="tu-btn tu-btn--ghost" data-bkall="0">Untick all</button></div>';
			$("wt-bknote").textContent = W.partial(sel) ? "Only the ticked parts are synced and backed up. What you untick stays as it is in the other copy." : "Everything is synced and backed up. Untick what you want to keep on this device only.";
		}
		$("wt-bkrows") && $("wt-bkrows").addEventListener("change", function (e) {
			var c = e.target.closest("[data-bk]"); if (!c) return; var S = api.S, k = c.dataset.bk, sel = S.bk = S.bk || {};
			if (k.indexOf("l:") === 0) { sel.off = sel.off || {}; if (c.checked) delete sel.off[k.slice(2)]; else sel.off[k.slice(2)] = 1; }
			else if (c.checked) delete sel[k]; else sel[k] = false;
			api.save(); paintSel(); if (st && st.p) later(800);
		});
		$("wt-bkrows") && $("wt-bkrows").addEventListener("click", function (e) {
			var b = e.target.closest("[data-bkall]"); if (!b) return; var S = api.S;
			if (b.dataset.bkall === "1") S.bk = {}; else { S.bk = { q: false, saved: false, chans: false, hist: false, off: {} }; S.lists.forEach(function (l) { S.bk.off[l.id] = 1; }); }
			api.save(); paintSel(); if (st && st.p) later(800);
		});
		$("wt-syncbtn").onclick = function () { var p = $("wt-sync"), open = p.hidden; p.hidden = !open; this.setAttribute("aria-expanded", String(open)); if (open) { paintSel(); paint(); paintHive(); p.scrollIntoView({ block: "nearest", behavior: "smooth" }); } };
		$("wt-sync-close").onclick = function () { $("wt-sync").hidden = true; $("wt-syncbtn").setAttribute("aria-expanded", "false"); };
		$("wt-sync").addEventListener("click", function (e) {
			var b = e.target.closest("[data-s]"); if (!b) return; var a = b.dataset.s;
			if (a === "file" || a === "fopen") connectFile(a === "fopen");
			else if (NAMES[a]) connectCloud(a);
			else if (a === "now") sync(true);
			else if (a === "stop") stop();
			else if (a === "allow") { if (handle) sync(true); else kv("get", "file").then(function (h) { if (!h) { msg("Pick the file again.", "err"); return; } handle = h; sync(true); }); }
			else if (a === "relog") { var p = st.p, c = P()[p].connect(); c.then(function () { st.code = ""; sync(true); }, function (x) { msg(x.message, "err"); }); }
		});
		// the file handle survives a reload, but the browser asks again before writing to it
		if (st && st.p === "file") kv("get", "file").then(function (h) {
			handle = h || null; if (!h) { st.code = "perm"; keep(); paint(); return; }
			(h.queryPermission ? h.queryPermission({ mode: "readwrite" }) : Promise.resolve("granted")).then(function (s) { if (s === "granted") sync(false); else { st.code = "perm"; keep(); paint(); } });
		}).catch(function () {});
		else if (st && st.p) later(1200);

		/* ---------- Hive backup ---------- */
		var HAPP = "watch", HNAME = "lists", hiveList = null, hbusy = false;
		var HV = function () { return window.MESHive; }, HS = function () { return window.MESHiveStore; };
		function hmsg(t, cls) { var m = $("wt-hive-msg"); m.textContent = t || ""; m.className = "wt-smsg" + (cls ? " is-" + cls : ""); }
		function encOn() { return $("wt-hive-enc").checked; }
		function kb(n) { return n < 1024 ? n + " B" : (n / 1024).toFixed(1) + " KB"; }
		function when(t) { var d = new Date(/Z$/.test(t) ? t : t + "Z"); return isNaN(d) ? t : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); }
		function paintHive() {
			var box = $("wt-hive-user"), u = HV() && HV().user();
			if (!HV() || !HS()) { box.innerHTML = '<p class="wt-smsg is-err">The Hive scripts did not load (blocked or offline). Reload the page to try again.</p>'; $("wt-hive-main").hidden = true; return; }
			try { $("wt-hive-enc").checked = localStorage.getItem(ENC) !== "0"; } catch (e) {}
			if (u) {
				box.innerHTML = '<span class="wt-hwho"><img src="' + HV().avatar(u.name) + '" alt="" width="24" height="24" loading="lazy"> Logged in as <b>@' + esc(u.name) + '</b></span> <button type="button" class="tu-btn tu-btn--ghost" data-h="logout">Log out</button>';
				$("wt-hive-main").hidden = false;
				var can = !HS().canEncrypt || HS().canEncrypt(); if (!can) $("wt-hive-enc").checked = false; $("wt-hive-enc").disabled = !can;
			} else {
				box.innerHTML = '<div class="wt-hlogin"><input class="tu-input" id="wt-hive-name" type="text" placeholder="Your Hive username" aria-label="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="17"><button type="button" class="tu-btn tu-btn--primary" data-h="login">Log in with Keychain</button></div>';
				$("wt-hive-main").hidden = true;
			}
			paintWarn();
		}
		function paintWarn() {
			var w = $("wt-hive-warn");
			if (HS() && HS().canEncrypt && !HS().canEncrypt()) { w.innerHTML = "⚠ <b>Logged in with the Keychain phone app:</b> it can't use your memo key (pick <b>🛡 Passphrase</b> under the Encrypt tick to encrypt anyway), so a backup made here is <b>public</b> on the Hive blockchain, readable by anyone, forever."; w.className = "wt-hwarn is-open"; return; }
			if (encOn()) { w.innerHTML = (HS().lockMode && HS().lockMode() === "pass" ? "🛡 Locked with your passphrase (quantum-safe): only the passphrase opens it." : "🔒 Encrypted: only your memo key can open it.") + " Others can still see that a backup exists, when, and its size. Saved permanently."; w.className = "wt-hwarn"; }
			else { w.innerHTML = "⚠ <b>Not encrypted:</b> every video link, playlist name and channel will be <b>public on the Hive blockchain, readable by anyone, forever</b>."; w.className = "wt-hwarn is-open"; }
		}
		function hbusyOn(on) { hbusy = on; ["wt-hive-save", "wt-hive-load"].forEach(function (id) { $(id).disabled = on; }); }
		function errText(e) { return (e && (e.message || e.error)) || String(e); }
		function hiveSave() {
			if (hbusy) return;
			var data = W.pick(W.snap(api.S, false), api.S.bk), n = W.snapCount(data);
			if (!n) { hmsg(W.partial(api.S.bk) ? "Nothing is ticked under \u201cWhat to back up\u201d (or the ticked lists are empty)." : "There is nothing to back up yet.", "err"); return; }
			var enc = encOn();
			if (!enc && !confirm("Back up WITHOUT encryption?\n\nAll your video links, playlists and channels will be public on the Hive blockchain, readable by anyone, and can never be deleted.")) return;
			hbusyOn(true);
			var u = HV().user();
			HS().rcPercent(u.name).catch(function () { return null; }).then(function (rc) {
				if (rc != null && rc < 3) throw new Error("Your account's Resource Credits are at " + rc.toFixed(0) + "%. They refill over about five days; try again later.");
				return HS().save(HAPP, HNAME, data, { encrypt: enc, onProgress: function (m) { hmsg(m); } }).then(function (r) {
					hmsg("Backed up " + n + " items to @" + u.name + " on Hive (" + kb(r.bytes) + (enc ? (r.header && r.header.e === 2 ? ", locked with your passphrase (quantum-safe)" : ", encrypted") : ", NOT encrypted") + "). It shows up in the list within a few seconds.", "ok");
					toast("Backed up to Hive"); hiveList = null; setTimeout(function () { hiveLoad(true); }, 4000);
				});
			}).catch(function (e) { hmsg(errText(e), "err"); }).then(function () { hbusyOn(false); });
		}
		function hiveLoad(quiet) {
			if (hbusy && !quiet) return;
			var u = HV().user(); if (!u) return;
			hbusyOn(true); if (!quiet) hmsg("Looking for your backups on Hive…");
			HS().list(u.name, { app: HAPP, name: HNAME, pages: 30 }).then(function (saves) {
				hiveList = saves.slice(0, 12); paintList();
				if (!quiet) hmsg(saves.length ? "Found " + saves.length + (saves.length === 1 ? " backup" : " backups") + "." : "No MES Watch backups on @" + u.name + " yet.", saves.length ? "" : "err");
			}).catch(function (e) { hmsg("Could not read from Hive: " + errText(e), "err"); }).then(function () { hbusyOn(false); });
		}
		function paintList() {
			var box = $("wt-hive-list");
			if (!hiveList || !hiveList.length) { box.innerHTML = ""; return; }
			box.innerHTML = '<table class="tu-table wt-htbl"><thead><tr><th scope="col">Saved</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col"><span class="wt-sr">Actions</span></th></tr></thead><tbody>' +
				hiveList.map(function (e, i) {
					return "<tr><td>" + esc(when(e.time)) + "</td><td>" + HS().lockLabel(e) + "</td><td>" + esc(kb(e.bytes)) + (e.complete ? "" : " (incomplete)") + "</td><td class=\"wt-hacts\">" +
						(e.complete ? '<button type="button" class="tu-btn tu-btn--primary" data-h="merge" data-i="' + i + '" title="Add what you don\'t have yet; keeps yours">Add to mine</button> <button type="button" class="tu-btn" data-h="replace" data-i="' + i + '" title="Replace your lists here with this backup">Replace</button> ' : "") +
						'<button type="button" class="tu-btn tu-btn--ghost" data-h="forget" data-i="' + i + '" title="Hide this backup from the list (it stays on the blockchain)">Hide</button>' +
						(e.trx ? ' <a href="' + HS().explorer(e.trx) + '" target="_blank" rel="noopener">on chain</a>' : "") + "</td></tr>";
				}).join("") + "</tbody></table>";
		}
		function restore(i, mode) {
			var e = hiveList && hiveList[i]; if (!e || hbusy) return;
			hbusyOn(true); hmsg(e.lock === "pass" ? "Unlocking with your passphrase…" : e.encrypted ? "Confirm in Keychain: open the backup with your memo key…" : "Opening the backup…");
			HS().load(e).then(function (data) {
				var mine = W.snap(api.S, true), undo = JSON.stringify(mine);
				if (mode === "replace") {
					if (!confirm("Replace your Up next, Saved, playlists and channels here with this backup (" + W.snapCount(data) + " items)? History stays. You can undo right after.")) { hmsg(""); return; }
					api.apply(W.replaceWith(mine, data));
					toast("Replaced with the Hive backup", function () { api.apply(JSON.parse(undo)); });
					hmsg("Loaded the backup.", "ok");
				} else {
					var r = W.mergeAdd(mine, data); api.apply(r.data);
					toast(r.added ? "Added " + r.added + " from Hive" : "Nothing new in that backup", r.added ? function () { api.apply(JSON.parse(undo)); } : null);
					hmsg(r.added ? "Added " + r.added + (r.added === 1 ? " item" : " items") + " you didn't have. Yours were kept." : "You already have everything in that backup.", "ok");
				}
			}).catch(function (x) { hmsg(errText(x), "err"); }).then(function () { hbusyOn(false); });
		}
		$("wt-hive").addEventListener("click", function (e) {
			var b = e.target.closest("[data-h]"); if (!b) return; var a = b.dataset.h;
			if (a === "login") {
				var name = ($("wt-hive-name").value || "").trim().replace(/^@/, "").toLowerCase();
				if (!name) { $("wt-hive-name").focus(); hmsg("Type your Hive username first.", "err"); return; }
				hmsg("Confirm the login in Keychain…");
				HV().login(name).then(function () { hmsg(""); paintHive(); hiveLoad(true); }).catch(function (x) { hmsg(errText(x), "err"); });
			} else if (a === "logout") { HV().logout(); hiveList = null; paintList(); hmsg(""); paintHive(); }
			else if (a === "merge" || a === "replace") restore(+b.dataset.i, a);
			else if (a === "forget") { var it = hiveList[+b.dataset.i]; if (!confirm("Hide this backup from the list? (It stays on the blockchain.)")) return; HS().forget(HAPP, HNAME, it.s).then(function () { hiveList.splice(+b.dataset.i, 1); paintList(); hmsg("Hidden from the list.", "ok"); }).catch(function (x) { hmsg(errText(x), "err"); }); }
		});
		$("wt-hive").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.id === "wt-hive-name") { e.preventDefault(); $("wt-hive").querySelector('[data-h="login"]').click(); } });
		$("wt-hive-enc").onchange = function () { try { localStorage.setItem(ENC, this.checked ? "1" : "0"); } catch (x) {} paintWarn(); };
		if (HS() && HS().encModeUI) HS().encModeUI($("wt-hive-enc"), function () { paintHive(); });
		$("wt-hive-save").onclick = hiveSave;
		$("wt-hive-load").onclick = function () { hiveLoad(false); };
		if (window.MESHive && MESHive.onChange) MESHive.onChange(function () { if (!$("wt-sync").hidden) { hiveList = null; paintList(); paintHive(); } });
		paint();
		if (/[?&]sync=1\b/.test(location.search) || location.hash === "#sync") $("wt-syncbtn").click();
		return { sync: sync };
	};
})();

/* MES Watch: "Your YouTube playlists" (window.WTYouTube(api), called once by app.js).
   Sign in with Google (Google Identity Services token client, read-only scope youtube.readonly) and bring in the person's own
   playlists, private ones too, plus Liked videos and My uploads, through the YouTube Data API (1 quota unit per page of 50).
   The access token lives only in this browser (localStorage "mes-watch:v1:yt" = {a, e, name}); it lasts an hour, then Google
   asks again with one click. Nothing goes through mes.fm. Private videos come in marked (it.pv): YouTube never plays them on
   other sites, so the player offers "Open on YouTube" for them.
   Setup (Google Cloud project mes-copy-text, the same OAuth client as Copy Text's Google Drive sync, origin https://mes.fm):
   APIs & Services -> enable "YouTube Data API v3". The scope is "sensitive": until Google verifies the app, sign-in shows an
   "unverified app" warning and works for up to 100 people. window.MES_WATCH_YT overrides the client id (testing only). */
(function () {
	"use strict";
	window.WTYouTube = function (api) {
		var W = window.MESWatch, $ = function (id) { return document.getElementById(id); }, esc = api.esc, toast = api.toast;
		var CLIENT = window.MES_WATCH_YT || "604980806442-dlqf3ur1qohoe67sc5i70qu4is9sfva9.apps.googleusercontent.com";
		var SCOPE = "https://www.googleapis.com/auth/youtube.readonly", TK = "mes-watch:v1:yt", BASE = "https://www.googleapis.com/youtube/v3/";
		var box = $("wt-ytacct"); if (!box) return {};
		var lists = null, me = null, busy = "", err = "", gisP = null, noch = false;
		function tok(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(TK) || "null"); if (v === null) localStorage.removeItem(TK); else localStorage.setItem(TK, JSON.stringify(v)); } catch (e) { return null; } }
		function live() { var t = tok(); return t && t.a && t.e > Date.now() + 30000 ? t : null; }

		function gis() {
			if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
			return gisP || (gisP = new Promise(function (res, rej) {
				var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
				s.onload = function () { res(); }; s.onerror = function () { gisP = null; rej(new Error("Google's sign-in script did not load (a blocker may have stopped it).")); };
				document.head.appendChild(s);
			}));
		}
		/* a valid token; with ask, opens Google's window (must start inside a click) */
		function ready(ask, pick) {
			var t = live(); if (t && !pick) return Promise.resolve(t.a);
			if (!ask) return Promise.reject(new Error("Google asks you to confirm again (once an hour)."));
			return gis().then(function () {
				return new Promise(function (res, rej) {
					var old = tok();
					var c = google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPE,
						callback: function (j) {
							if (j.error || !j.access_token) return rej(new Error(j.error_description || j.error || "Google sign-in failed."));
							if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(j, SCOPE)) return rej(new Error("Google did not give access to your YouTube account. Sign in again and tick the YouTube box."));
							tok({ a: j.access_token, e: Date.now() + (+j.expires_in || 3600) * 1000, name: (old && old.name) || "" }); res(j.access_token);
						},
						error_callback: function (e) { rej(new Error(e && e.type === "popup_failed_to_open" ? "The browser blocked Google's window: allow pop-ups for mes.fm." : "The Google window was closed.")); } });
					// pick = show Google's account / Brand Account (channel) chooser again
					c.requestAccessToken({ prompt: pick ? "select_account consent" : old ? "" : "consent" });
				});
			});
		}
		function call(path, params, ask) {
			return ready(ask).then(function (a) {
				var q = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
				return fetch(BASE + path + "?" + q, { headers: { Authorization: "Bearer " + a }, credentials: "omit" }).then(function (r) {
					return r.json().catch(function () { return {}; }).then(function (j) {
						if (r.ok) return j;
						if (r.status === 401) tok(null);
						throw new Error(W.ytApiError(r.status, j));
					});
				});
			});
		}
		function playlistItems(id, ask) {
			var out = [], skipped = 0;
			function page(pt) {
				var p = { part: "snippet,contentDetails,status", playlistId: id, maxResults: 50 }; if (pt) p.pageToken = pt;
				return call("playlistItems", p, ask).then(function (j) {
					(j.items || []).forEach(function (x) { var it = W.ytFromApi(x); if (it && W.indexOf(out, it.key) < 0) out.push(it); else if (!it) skipped++; });
					if (j.nextPageToken && out.length < W.MAX_LIST) return page(j.nextPageToken);
					return { items: out.slice(0, W.MAX_LIST), skipped: skipped, more: !!j.nextPageToken || out.length > W.MAX_LIST };
				});
			}
			return page("");
		}
		function loadLists(ask) {
			busy = "Getting your playlists from YouTube…"; err = ""; noch = false; render();
			return call("channels", { part: "snippet,contentDetails", mine: "true" }, ask).then(function (c) {
				var ch = (c.items || [])[0], rel = (ch && ch.contentDetails && ch.contentDetails.relatedPlaylists) || {};
				me = ch ? { name: (ch.snippet && ch.snippet.title) || "", th: ((ch.snippet && ch.snippet.thumbnails && ch.snippet.thumbnails["default"]) || {}).url || "" } : { name: "" };
				var t = tok(); if (t) { t.name = me.name; tok(t); }
				var out = [], extra = [];
				if (rel.likes) extra.push({ id: rel.likes, name: "Liked videos", n: 0, privacy: "private", special: 1 });
				if (rel.uploads) extra.push({ id: rel.uploads, name: "My uploads" + (me.name ? " (" + me.name + ")" : ""), n: 0, privacy: "", special: 1 });
				function page(pt) {
					var p = { part: "snippet,contentDetails,status", mine: "true", maxResults: 50 }; if (pt) p.pageToken = pt;
					return call("playlists", p).then(function (j) { out = out.concat(W.ytListsFromApi(j)); if (j.nextPageToken && out.length < 500) return page(j.nextPageToken); });
				}
				// no channel: still ask for the account's own playlists (YouTube keeps them on the account), and its liked videos ("LL")
				if (!ch) extra.push({ id: "LL", name: "Liked videos", n: 0, privacy: "private", special: 1 });
				return page("").catch(function (e) { if (ch) throw e; }).then(function () {
					noch = !ch && !out.length; lists = extra.concat(out); busy = ""; render();
				});
			}).catch(function (e) { busy = ""; err = e.message; render(); });
		}
		function imported(id) { for (var i = 0; i < api.S.lists.length; i++) if (api.S.lists[i].src === id) return api.S.lists[i]; return null; }
		function bring(ps) {
			var done = 0, pv = 0, cut = 0, bad = [];
			busy = "Bringing in " + ps.length + " playlist" + (ps.length > 1 ? "s" : "") + "…"; err = ""; render();
			return ps.reduce(function (pr, p) {
				return pr.then(function () {
					return playlistItems(p.id, true).then(function (r) {
						api.upsertList(p.id, p.name, r.items); done++; pv += r.items.filter(function (x) { return x.pv; }).length; if (r.more) cut++;
					}, function (e) { bad.push(p.name + ": " + e.message); });
				});
			}, Promise.resolve()).then(function () {
				busy = ""; err = bad.join(" "); render(); api.changed();
				if (done) toast((done === 1 ? '"' + ps[0].name + '" is' : done + " playlists are") + " in My playlists" + (pv ? " (" + pv + " private: those open on YouTube)" : "") + (cut ? ". Only the first " + W.MAX_LIST + " videos of a list are kept." : ""));
			});
		}
		function render() {
			var t = tok(), on = !!(t && t.a), L = lists;
			var h = '<div class="wt-ythead"><b>▶&#xFE0E; Your YouTube playlists</b>';
			if (!on) {
				h += '<button type="button" class="tu-btn tu-btn--primary" data-yt="in">Sign in with Google</button></div>' +
					'<p class="wt-ytnote">Bring in your own playlists (private ones too), your liked videos and your uploads. Read-only: mes.fm can\'t change anything on your YouTube. The sign-in stays in this browser; nothing goes to mes.fm. Private videos only play on youtube.com, so they open there.</p>';
			} else {
				h += '<span class="wt-ytwho">' + (t.name || (me && me.name) ? "Signed in as <b>" + esc(t.name || me.name) + "</b>" : "Signed in") + '</span>' +
					'<button type="button" class="tu-btn tu-btn--ghost" data-yt="show">' + (L ? "↻ Refresh" : "Show my playlists") + '</button>' +
					'<button type="button" class="' + (noch ? "tu-btn tu-btn--primary" : "tu-btn tu-btn--ghost") + '" data-yt="pick" title="Sign in with another Google account or another YouTube channel (Brand Account)">Switch channel</button>' +
					'<button type="button" class="tu-btn tu-btn--ghost" data-yt="out">Sign out</button></div>';
			}
			if (busy) h += '<p class="wt-ytmsg" role="status">' + esc(busy) + '</p>';
			if (err) h += '<p class="wt-ytmsg wt-yterr" role="alert">' + esc(err) + (/sign in again|confirm again/i.test(err) ? ' <button type="button" class="wt-b" data-yt="in">Sign in</button>' : "") + '</p>';
			if (on && L) {
				if (noch) h += '<p class="wt-ytmsg wt-yterr" role="alert">YouTube listed no playlists of your own for this Google sign-in (it has no channel). If they belong to a channel with its own name (a Brand Account), press Switch channel and pick <b>that channel</b> in Google&#39;s "Choose an account or brand account" step.</p>';
				if (!L.length) h += '<p class="wt-ytnote">No playlists on this YouTube account yet.</p>';
				else {
					h += '<div class="wt-ytrows">' + L.map(function (p, i) {
						var have = imported(p.id), pr = p.privacy === "private" ? "🔒&#xFE0E; private" : p.privacy === "unlisted" ? "unlisted" : p.special ? "" : "public";
						return '<div class="wt-ytrow"><span class="wt-ytname"><b>' + esc(p.name) + '</b><small>' + [p.n ? p.n + " video" + (p.n === 1 ? "" : "s") : "", pr, have ? "✓ in My playlists" : ""].filter(Boolean).join(" · ") + '</small></span>' +
							'<button type="button" class="wt-b" data-yi="' + i + '" title="' + (have ? "Get the newest version from YouTube" : "Add to My playlists") + '">' + (have ? "↻ Update" : "+ Add") + '</button></div>';
					}).join("") + '</div>' +
					'<div class="wt-ytfoot"><button type="button" class="tu-btn tu-btn--ghost" data-yt="all">+ Add all ' + L.length + '</button></div>';
				}
			}
			box.innerHTML = h;
		}
		box.addEventListener("click", function (e) {
			var b = e.target.closest("[data-yt],[data-yi]"); if (!b || busy) return;
			var a = b.getAttribute("data-yt");
			if (a === "in" || a === "show") { err = ""; ready(true).then(function () { return loadLists(true); }, function (x) { err = x.message; render(); }); return; }
			if (a === "pick") {
				var o = tok(); if (o && o.a && window.google && google.accounts && google.accounts.oauth2) try { google.accounts.oauth2.revoke(o.a, function () {}); } catch (x) {}
				tok(null); lists = null; me = null; err = ""; render();
				ready(true, true).then(function () { return loadLists(true); }, function (x) { err = x.message; render(); }); return;
			}
			if (a === "out") {
				var t = tok(); if (t && t.a && window.google && google.accounts && google.accounts.oauth2) try { google.accounts.oauth2.revoke(t.a, function () {}); } catch (x) {}
				tok(null); lists = null; me = null; noch = false; err = ""; render(); toast("Signed out of YouTube here. Your imported playlists stay."); return;
			}
			if (a === "all" && lists) { bring(lists.slice()); return; }
			var i = b.getAttribute("data-yi"); if (i != null && lists && lists[+i]) bring([lists[+i]]);
		});
		// load Google's script early, so the click that signs in can open its window at once (pop-up blockers)
		box.addEventListener("pointerenter", function () { gis().catch(function () {}); }, { once: true });
		box.addEventListener("focusin", function () { gis().catch(function () {}); }, { once: true });
		render();
		return {
			shown: function () { if (live() && !lists && !busy && !err) loadLists(false); }
		};
	};
})();

/* MES Watch -- mes.fm/watch. A plain player for YouTube (IFrame API, nocookie), 3Speak (HLS in our own <video>), Odysee (file in our own <video>),
   direct media files, and the own embed players of Rumble / BitChute / X. Lists (Up next, Saved, History with resume points) live in
   localStorage mes-watch:v1; nothing is sent to MES. */
(function () {
	'use strict';
	var W = window.MESWatch, $ = function (id) { return document.getElementById(id); };
	var KEY = 'mes-watch:v1', HLS_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js';
	var S = { q: [], i: -1, saved: [], hist: [], lists: [], chans: [], shorts: false, rate: 1, tab: 'q', auto: true, priv: true, cc: false, keepTrack: false, bk: {}, histOn: true, cm: false, pz: true, zctl: true, pzHint: 0, zoom: { k: 1, x: 0, y: 0 }, spdL: false, zmL: false, qAt: 'end', qRev: false };
	var openList = null;
	try { var raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw) for (var k in S) if (raw[k] != null) S[k] = raw[k]; } catch (e) {}
	if (!S.bk || typeof S.bk !== 'object') S.bk = {};
	W.keepTrack = !!S.keepTrack;
	/* links saved before tracking codes were dropped (si=, utm_..., Rumble pub=, X s= / t=): clean them once */
	function cleanAll() {
		var f = function (L) { (L || []).forEach(function (x) { if (x && x.u) { var c = W.clean(x.u); if (c !== x.u) { x.u = c; if (x.k === 'direct' || !x.id) { x.id = x.k === 'direct' ? c : x.id; x.key = W.key(x); } } } }); };
		f(S.q); f(S.saved); f(S.hist); (S.lists || []).forEach(function (l) { f(l.items); });
	}
	if (!S.keepTrack) cleanAll();
	var saveHooks = [];
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} saveHooks.forEach(function (f) { try { f(); } catch (x) {} }); }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function toast(t, undo, ms) {
		var x = $('wt-toast'); x.textContent = t;
		if (undo) { var b = document.createElement('button'); b.type = 'button'; b.className = 'wt-tundo'; b.textContent = 'Undo'; b.onclick = function () { x.classList.remove('tu-toast--show'); undo(); }; x.appendChild(document.createTextNode(' ')); x.appendChild(b); }
		x.classList.add('tu-toast--show'); clearTimeout(x._t); x._t = setTimeout(function () { x.classList.remove('tu-toast--show'); }, ms || (undo ? 6000 : 2200));
	}
	function msg(t) { $('wt-msg').textContent = t || ''; }
	function copy(t, said) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(said || 'Link copied'); }, function () { window.prompt('Copy this link:', t); }); }
	function loadScript(u) { return new Promise(function (res, rej) { var x = document.createElement('script'); x.src = u; x.onload = res; x.onerror = function () { rej(new Error('Could not load the player.')); }; document.head.appendChild(x); }); }

	/* ---------- titles / thumbnails (filled in lazily, shared by all lists) ---------- */
	var META = {}, metaBusy = 0, metaQ = [];
	function setMeta(key, t, th) {
		if (!t && !th) return; META[key] = { t: t, th: th };
		// a 3Speak title that is only the uploaded file name gives way to the real (Hive post) title
		function better(x) { return t && (!x.t || (x.k === '3speak' && W.isFileName(x.t) && !W.isFileName(t))); }
		[S.q, S.saved, S.hist].concat(S.lists.map(function (l) { return l.items; })).forEach(function (L) { L.forEach(function (x) { if (x.key === key) { if (better(x)) x.t = t; if (th && !x.th) x.th = th; } }); });
		if (cur && cur.key === key) { if (better(cur)) cur.t = t; if (th && !cur.th) cur.th = th; showMeta(); }
		save(); renderListSoon();
	}
	function needMeta(it) {
		if ((it.t && it.th && !(it.k === '3speak' && W.isFileName(it.t))) || META[it.key] || metaQ.some(function (x) { return x.key === it.key; })) return;
		if (!/^(youtube|3speak|odysee)$/.test(it.k) && !(it.k === 'x' && it.id)) return;
		META[it.key] = { pending: 1 }; metaQ.push(it); pumpMeta();
	}
	function pumpMeta() {
		while (metaBusy < 3 && metaQ.length) {
			var it = metaQ.shift(); metaBusy++;
			fetchMeta(it).then(function (r) { if (r) setMeta(r.key, r.t, r.th); }, function () {}).then(function () { metaBusy--; pumpMeta(); });
		}
	}
	function fetchMeta(it) {
		if (it.k === 'youtube') return fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + it.id), { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return j && { key: it.key, t: j.title, th: it.th }; });
		if (it.k === '3speak') return speakInfo(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'odysee') return odyseeGet(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'vimeo' && it.id) return vimeoMeta(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'x' && it.id) return xGet(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'bitchute' && it.id) return bitchuteGet(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		return Promise.resolve(null);
	}
	var spkCache = {};
	function speakInfo(it) {
		if (spkCache[it.key]) return spkCache[it.key];
		var p = speakInfo0(it); spkCache[it.key] = p; p.catch(function () { delete spkCache[it.key]; });
		return p;
	}
	function speakInfo0(it) {
		return fetch('https://play.3speak.tv/api/embed?v=' + encodeURIComponent(it.id).replace('%2F', '/'), { credentials: 'omit' }).then(function (r) {
			if (!r.ok) throw new Error('3Speak answered ' + r.status + '.'); return r.json();
		}).then(function (j) {
			var u = j && (j.videoUrl || j.videoUrlFallback1 || j.videoUrlFallback2);
			if (!u) throw new Error('3Speak has no video for that link.');
			var du = (window.MESYA && MESYA.speakUrl) ? MESYA.speakUrl(u) : u;
			// relay = 3Speak's own play.3speak.tv/hls address: used when the real address inside it fails (a suspended CDN host, Nov 2026)
			var info = { url: du, relay: du !== u ? u : '', title: j.title || '', thumb: j.thumbnail || j.thumbnailUrl || '', owner: j.owner || '', hive: j.hivePermlink || j.permlink || '', vp: j.permlink || String(it.id).split('/')[1] || '' };
			// newer uploads: the embed API's title is the uploaded file name; the real title is on the Hive post
			if (!W.isFileName(info.title) || !info.owner || !info.hive) return info;
			return hiveTitle(info.owner, info.hive).then(function (t) { if (t) info.title = t; return info; }, function () { return info; });
		});
	}
	function hiveTitle(author, permlink) {
		var nodes = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];
		function tryN(i) {
			return fetch(nodes[i], { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'bridge.get_post', params: { author: author, permlink: permlink }, id: 1 }) })
				.then(function (r) { return r.json(); }).then(function (j) { var r = j && j.result; if (!r) throw new Error('no answer'); return String(r.title || (r.json_metadata && r.json_metadata.video && r.json_metadata.video.info && r.json_metadata.video.info.title) || '').trim(); })
				.catch(function (e) { if (i + 1 < nodes.length) return tryN(i + 1); throw e; });
		}
		return tryN(0);
	}
	function odyseeInfo(uri) {
		return fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=resolve', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'resolve', params: { urls: [uri] }, id: 1 }) })
			.then(function (r) { return r.json(); }).then(function (j) { var c = j && j.result && j.result[uri], v = (c && c.value) || {}; return { title: v.title || '', thumb: (v.thumbnail && v.thumbnail.url) || '' }; });
	}
	var odyCache = {};
	function odyseeGet(it) {
		if (odyCache[it.key]) return odyCache[it.key];
		var uri = 'lbry://' + String(it.id).split('/').map(function (s) { return s.replace(/:([0-9a-f]+)$/i, '#$1'); }).join('/');
		var p = fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=get', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'get', params: { uri: uri, save_file: false }, id: 1 }) })
			.then(function (r) { return r.json(); }).then(function (j) {
				var res = j && j.result; if (!res || !res.streaming_url) throw new Error('Odysee could not find that video.');
				return odyseeInfo(uri).then(function (i) { return { url: res.streaming_url, title: i.title, thumb: i.thumb }; }, function () { return { url: res.streaming_url, title: '', thumb: '' }; });
			});
		odyCache[it.key] = p; p.catch(function () { delete odyCache[it.key]; });
		return p;
	}

	/* BitChute: its API (no CORS for other sites) gives the plain mp4, which plays in our own <video> with speed control;
	   mes.fm/api/bitchute-media looks it up. Anything wrong -> BitChute's own embed player, as before. */
	var bcCache = {};
	function bitchuteGet(it) {
		if (bcCache[it.key]) return bcCache[it.key];
		var p = fetch('https://mes.fm/api/bitchute-media?id=' + encodeURIComponent(it.id), { credentials: 'omit' })
			.then(function (r) { if (!r.ok) throw new Error('no file'); return r.json(); })
			.then(function (j) { if (!j || !j.url) throw new Error('no file'); return { url: j.url, title: j.title || '', thumb: j.thumb || '' }; });
		bcCache[it.key] = p; p.catch(function () { delete bcCache[it.key]; });
		return p;
	}
	function bcFallback(g) {
		if (g !== gen || !cur) return;
		if (cur.k === 'x') W.noX[cur.key] = 1; else W.noBC[cur.key] = 1; var p = position(); play(cur, p && p.pos > 1 ? { t: Math.floor(p.pos) } : {});
	}

	/* X: X's syndication API (CORS only for X's own embed) gives the post's mp4 files; mes.fm/api/x-media looks them up and
	   the file plays in our own <video>. video.twimg.com answers 403 to any other site's Referer, so while an X video is
	   showing the page sends no Referer (meta referrer; YouTube / Vimeo / embeds set their own referrerPolicy on the frame).
	   No video file -> X's own embed (dark card on the black stage), with the post's text as the title. */
	var xCache = {};
	function xGet(it) {
		if (xCache[it.key]) return xCache[it.key];
		var p = fetch('https://mes.fm/api/x-media?id=' + encodeURIComponent(it.id), { credentials: 'omit' })
			.then(function (r) { if (!r.ok) throw new Error('no info'); return r.json(); })
			.then(function (j) { if (!j) throw new Error('no info'); return { url: j.url || '', variants: j.variants || [], title: j.title || '', thumb: j.thumb || '', gif: !!j.gif }; });
		xCache[it.key] = p; p.catch(function () { delete xCache[it.key]; });
		return p;
	}
	function xFile(it) {
		return xGet(it).then(function (i) {
			if (!i.url) { if (i.title || i.thumb) setMeta(it.key, i.title, i.thumb); throw new Error('no file'); }
			var st = $('wt-stage'), px = Math.round(((st && st.clientWidth) || 960) * (window.devicePixelRatio || 1));
			var qs = W.qList(i.variants), q = W.qPick(qs, S.vq), url = q ? q.url : W.xPick(i.variants, px) || i.url;
			return { url: url, title: i.title, thumb: i.thumb, gif: i.gif, qs: qs, auto: W.xPick(i.variants, px) || i.url };
		});
	}
	var refMeta = null;
	function noReferrer(on) {
		if (!refMeta) { if (!on) return; refMeta = document.createElement('meta'); refMeta.name = 'referrer'; document.head.appendChild(refMeta); }
		refMeta.content = on ? 'no-referrer' : 'strict-origin-when-cross-origin';
	}

	/* Vimeo: title / thumbnail from its oEmbed (CORS-open); the player is Vimeo's iframe driven by its player.js API */
	var VIMEO_JS = 'https://cdn.jsdelivr.net/npm/@vimeo/player@2.25.1/dist/player.min.js', vmLoading = null, vmMetaC = {};
	function vimeoMeta(it) {
		if (vmMetaC[it.key]) return vmMetaC[it.key];
		var p = fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(it.u.split('#')[0]), { credentials: 'omit' })
			.then(function (r) { if (!r.ok) throw new Error('no info'); return r.json(); })
			.then(function (j) { return { title: j.title || '', thumb: String(j.thumbnail_url || '').replace(/_\d+x\d+(?=\?|$)/, '_640x360').replace(/-d_\d+x\d+/, '-d_640x360') }; });
		vmMetaC[it.key] = p; p.catch(function () { delete vmMetaC[it.key]; });
		return p;
	}
	function vimeoApi() {
		if (window.Vimeo && Vimeo.Player) return Promise.resolve();
		return vmLoading || (vmLoading = loadScript(VIMEO_JS).catch(function (e) { vmLoading = null; throw new Error('Vimeo\'s player could not be loaded (a blocker may be stopping it).'); }));
	}

	/* ---------- the player ---------- */
	var cur = null, gen = 0, yt = null, vm = null, vid = null, hls = null, saveT = 0, rateNote = 0;
	/* YouTube's embed stops at 2x; the MES Video Speed Controller extension (1.3+) runs inside YouTube's frame and sets the
	   video's own speed when asked (ytBr = its last answer for the current player, null = no answer yet) */
	var ytBr = null, ytSped = false;
	function ytFrame() { try { var f = yt && yt.getIframe && yt.getIframe(); return f && f.contentWindow; } catch (e) { return null; } }
	function ytPost(msg) { var w = ytFrame(); if (w) try { w.postMessage(msg, '*'); } catch (e) {} }
	function ytFast() { return ytBr && ytBr.video; }
	window.addEventListener('message', function (e) {
		var d = e.data; if (!d || d.mesvs !== 'ack' || !yt || e.source !== ytFrame()) return;
		var first = !ytBr; ytBr = d;
		if (first && d.video && S.rate > W.ytMax) ytPost({ mesvs: 'rate', r: S.rate });
		syncSpeed();
	});
	function ytMaxNow() { return ytFast() ? W.SPEED_MAX : W.ytMax; }
	function ytRate(r) { return Math.max(0.25, Math.min(ytMaxNow(), r)); }
	function histRec(it) { var i = W.indexOf(S.hist, it.key); return i < 0 ? null : S.hist[i]; }
	function teardown() {
		clearInterval(saveT); saveT = 0;
		qSrc = null; ytOwnOff(); if (vid || hls || yt) setTimeout(paintQ, 0);
		capSrc = null; if (aiJob) aiJob.cancel = true; aiCapHide();
		if (yt) { try { yt.destroy(); } catch (e) {} yt = null; } ytBr = null; ytSped = false;
		if (vm) { try { vm.p.destroy(); } catch (e) {} vm = null; }
		if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
		if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (e) {} vid = null; }
		setStage('');
	}
	function setStage(h) { $('wt-stage').innerHTML = h; zoomLayer(); }
	function position() {
		try { if (yt && yt.getCurrentTime) return { pos: yt.getCurrentTime() || 0, dur: yt.getDuration() || 0 }; } catch (e) {}
		if (vm) return { pos: vm.pos, dur: vm.dur };
		if (vid) return { pos: vid.currentTime || 0, dur: isFinite(vid.duration) ? vid.duration : 0 };
		return null;
	}
	function remember() {
		if (!cur || S.histOn === false) return; var p = position(); if (!p || (!p.pos && !p.dur)) return;
		S.hist = W.touch(S.hist, cur, p.pos, p.dur); save(); if (S.tab === 'hist') renderListSoon();
	}
	window.addEventListener('pagehide', remember);
	// coming back from another app / the home screen (phones): YouTube and some browsers start the video again at 1x
	// while still saying 2x, so put the chosen speed back after every return
	var visAt = 0, nudgeAt = 0;
	function reapplySpeed() {
		if (holdOn || !cur) return;
		if (vid && Math.abs(vid.playbackRate - S.rate) > 0.001) { try { vid.defaultPlaybackRate = S.rate; vid.playbackRate = S.rate; } catch (e) {} }
		if (vm) { try { vm.p.setPlaybackRate(W.vmSpeed(S.rate)).catch(function () {}); } catch (e) {} }
		if (yt && yt.setPlaybackRate) {
			var r = W.ytSpeed(S.rate);
			if (Date.now() - nudgeAt < 5000) return syncSpeed();
			ytSped = false; // the next "playing" nudges it again
			try { if (yt.getPlayerState && yt.getPlayerState() === 1 && Math.abs(r - 1) > 0.001) { ytSped = true; nudgeAt = Date.now(); yt.setPlaybackRate(1); setTimeout(function () { try { if (!holdOn) yt.setPlaybackRate(W.ytSpeed(S.rate)); } catch (e) {} }, 60); } } catch (e) {}
			if (ytFast()) ytPost({ mesvs: 'rate', r: S.rate });
		}
		syncSpeed();
	}
	document.addEventListener('visibilitychange', function () {
		visAt = Date.now();
		if (document.hidden) { remember(); if (yt) ytSped = false; return; }
		[250, 1200, 3000].forEach(function (ms) { setTimeout(reapplySpeed, ms); });
	});
	window.addEventListener('pageshow', function (e) { if (e.persisted) { visAt = Date.now(); setTimeout(reapplySpeed, 250); } });

	function play(it, opts) {
		opts = opts || {};
		remember();
		var j = W.indexOf(S.q, it.key);
		if (j < 0) { S.q = S.q.slice(); S.q.splice(Math.max(0, S.i + 1), 0, it); j = Math.max(0, S.i + 1); }
		S.i = j; cur = S.q[j]; save();
		var g = ++gen; teardown(); ytCcSure = false; ytCcTill = Date.now() + 15000; ytHand(false);
		var stage = $('wt-stage'), mode = W.mode(cur), start = opts.t != null ? opts.t : W.resumeAt(cur, histRec(cur));
		noReferrer(mode === 'xvid');
		showMeta(); renderList(); needMeta(cur);
		if (cur.pv && mode === 'yt') { failed('This video is private. YouTube only plays private videos on youtube.com, signed in to an account that may see it.'); syncSpeed(); return; }
		if (S.histOn !== false) { S.hist = W.touch(S.hist, cur, start, (histRec(cur) || {}).dur || 0); save(); }
		if (WHOST && WHOST.outside && WHOST.outside(mode)) {   // the iPhone app: YouTube refuses to play inside an app's own page, so it plays on mes.fm/watch in the in-app browser
			var ou = W.shareUrl('https://mes.fm/watch', [cur], start || 0);
			setStage('<div class="wt-empty"><b>' + esc(W.label(cur)) + '</b><span>YouTube only plays on a website, so this opens mes.fm/watch in a window over the app.</span><a class="tu-btn tu-btn--primary" href="' + esc(ou) + '" target="_blank" rel="noopener">▶&#xFE0E; Play it</a></div>');
			WHOST.open(ou); syncSpeed(); return;
		}
		if (mode === 'yt') {
			var holder;
			if (S.priv) {
				// our own frame, loaded without the person's cookies (credentialless: Chromium browsers), so nothing reaches their YouTube history
				holder = document.createElement('iframe'); holder.id = 'wt-yt'; holder.setAttribute('credentialless', ''); try { holder.credentialless = true; } catch (e) {}
				holder.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'; holder.allowFullscreen = true; holder.title = W.label(cur);
				holder.referrerPolicy = 'strict-origin-when-cross-origin';
				holder.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(cur.id) + '?enablejsapi=1&rel=0&playsinline=1&iv_load_policy=3&autoplay=1' + (S.cc ? '&cc_load_policy=1' : '') + '&start=' + (start || 0) + '&origin=' + encodeURIComponent(location.origin);
			} else { holder = document.createElement('div'); holder.id = 'wt-yt'; }
			stage.appendChild(holder);
			ensureYT().then(function () {
				if (g !== gen) return;
				yt = new YT.Player('wt-yt', { host: S.priv ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com', videoId: cur.id, width: '100%', height: '100%',
					playerVars: { rel: 0, playsinline: 1, modestbranding: 1, autoplay: 1, start: start || 0, iv_load_policy: 3, cc_load_policy: S.cc ? 1 : 0 },
					events: {
						onReady: function (e) { if (g !== gen) return; try { var ar = e.target.getAvailablePlaybackRates && e.target.getAvailablePlaybackRates(); if (ar && ar.length) W.ytMax = Math.max(2, Math.max.apply(null, ar)); } catch (x) {} ytNote(); [0, 700, 2000, 5000].forEach(function (ms) { setTimeout(function () { if (g === gen && !ytBr) ytPost({ mesvs: 'ping' }); }, ms); }); try { e.target.setPlaybackRate(W.ytSpeed(S.rate)); e.target.playVideo(); var d = e.target.getVideoData(); if (d && d.title) setMeta(cur.key, d.title, cur.th); } catch (x) {} syncSpeed(); },
						onStateChange: function (e) {
							if (g !== gen) return;
							if (e.data === 0) ended();
							if (e.data === 1) { [0, 600, 1800].forEach(function (ms) { setTimeout(function () { if (g === gen) ytCcStart(); }, ms); }); ytPeek(1); } else ytPeek(e.data === 2 ? 3200 : 0);
							// YouTube accepts the speed before playing and reports it, but starts the video at 1x anyway (seen after reopening
							// the page): once it really plays, nudge it to 1x and back so the speed sticks
							if (e.data === 1 && !ytSped) { ytSped = true; nudgeAt = Date.now(); var r = W.ytSpeed(S.rate), P = e.target; if (Math.abs(r - 1) > 0.001 && !holdOn) { try { P.setPlaybackRate(1); } catch (x) {} setTimeout(function () { if (g === gen && !holdOn) { try { P.setPlaybackRate(W.ytSpeed(S.rate)); } catch (x) {} if (ytFast()) ytPost({ mesvs: 'rate', r: S.rate }); syncSpeed(); } }, 60); } }
						},
						onApiChange: function () { if (g === gen) ytCcStart(); },
						onError: function (e) { if (g === gen) failed(e && (e.data === 100 || e.data === 5) ? 'YouTube says this video is unavailable (removed or private).' : 'YouTube would not play this video here (the owner may have turned off playing on other sites).'); }
					} });
				saveT = setInterval(remember, 5000); paintQ();
			}, function (e) { if (g === gen) failed(e.message); });
		} else if (mode === 'hls' || mode === 'odysee' || mode === 'file' || mode === 'local' || mode === 'bitchute' || mode === 'xvid') {
			setStage('<p class="wt-loading">' + (mode === 'local' ? 'Opening the file…' : 'Loading the video…') + '</p>');
			var src = mode === 'local' ? localSrc(cur) : mode === 'hls' ? speakInfo(cur) : mode === 'odysee' ? odyseeGet(cur) : mode === 'bitchute' ? bitchuteGet(cur) : mode === 'xvid' ? xFile(cur) : Promise.resolve({ url: cur.u, title: cur.t });
			src.then(function (info) {
				if (g !== gen) return;
				if (info.title || info.thumb) setMeta(cur.key, info.title, info.thumb);
				var v = document.createElement('video'); v.controls = true; v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback'); v.disablePictureInPicture = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.autoplay = true; v.preload = 'auto';
				if (info.thumb) v.poster = info.thumb;
				if (info.gif) v.loop = true;
				setStage(''); stage.appendChild(v); vid = v;
				if (mode === 'hls') speakSubs(info, g);
				if (mode === 'xvid' && info.qs) qFiles(v, info, g);
				v.defaultPlaybackRate = S.rate; v.playbackRate = S.rate;
				v.addEventListener('loadedmetadata', function () { if (start && start < (v.duration || 1e9) - 5) v.currentTime = start; v.defaultPlaybackRate = S.rate; v.playbackRate = S.rate; }, { once: true });
				// a (re)load resets the speed to the default on some browsers / hls.js: set it again once it really plays
				v.addEventListener('playing', function () { if (g === gen && !holdOn && Math.abs(v.playbackRate - S.rate) > 0.001) { v.defaultPlaybackRate = S.rate; v.playbackRate = S.rate; } });
				v.addEventListener('ended', function () { if (g === gen) ended(); });
				v.addEventListener('loadeddata', function () { if (g === gen) { applyCC(true); paintCC(); paintCapOpt(); } });
				v.addEventListener('webkitbeginfullscreen', function () { if (g === gen) applyCC(true); }); v.addEventListener('webkitendfullscreen', function () { if (g === gen) applyCC(true); });
				v.addEventListener('ratechange', function () { if (g === gen && !holdOn && Math.abs(v.playbackRate - S.rate) > 0.001) { if (document.hidden || Date.now() - visAt < 4000) { setTimeout(reapplySpeed, 50); return; } S.rate = v.playbackRate; save(); syncSpeed(); } });
				v.addEventListener('error', function () { if (g !== gen) return; if (mode === 'bitchute' || mode === 'xvid') bcFallback(g); else if (!hls && info.relay && v.src !== info.relay) { v.src = info.relay; var pr2 = v.play(); if (pr2 && pr2.catch) pr2.catch(function () {}); } else failed(mode === 'local' ? 'This browser can\'t play this kind of file (' + (String(cur.t).split('.').pop() || 'file').toUpperCase() + '). MP4, WebM, MP3 and M4A play everywhere.' : 'This browser could not play the video file.'); });
				if (mode === 'local' && !cur.th) grabThumb(v, g);
				if (mode === 'hls' && !(window.MESYA && MESYA.hlsNative ? MESYA.hlsNative(v) : v.canPlayType('application/vnd.apple.mpegurl'))) {
					return (window.Hls ? Promise.resolve() : loadScript(HLS_URL)).then(function () {
						if (g !== gen) return; if (!window.Hls || !Hls.isSupported()) throw new Error('This browser can\'t play 3Speak videos here.');
						hls = new Hls();
						hls.on(Hls.Events.MANIFEST_PARSED, function () { if (g === gen && hls) qHls(hls); }); hls.on(Hls.Events.LEVEL_SWITCHED, function () { if (g === gen) paintQ(); });
						hls.loadSource(info.url); hls.attachMedia(v);
						var relayed = false;
						hls.on(Hls.Events.ERROR, function (ev, d) {
							if (!d || !d.fatal || g !== gen) return;
							if (info.relay && !relayed) { relayed = true; var t0 = v.currentTime || 0; hls.loadSource(info.relay); if (t0 > 1) v.addEventListener('loadedmetadata', function () { v.currentTime = t0; }, { once: true }); return; }
							failed('3Speak stopped sending the video.');
						});
					});
				}
				v.src = info.url;
				var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
			}).catch(function (e) { if (g !== gen) return; if (mode === 'bitchute' || mode === 'xvid') bcFallback(g); else if (e && e.missing) localMissing(g); else failed(e.message); });
			saveT = setInterval(remember, 5000);
		} else if (mode === 'vimeo') {
			var vf = document.createElement('iframe'); vf.src = cur.e.replace('#', (cur.e.indexOf('?') < 0 ? '?' : '&') + 'autoplay=1#');
			vf.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'; vf.allowFullscreen = true; vf.referrerPolicy = 'strict-origin-when-cross-origin'; vf.title = W.label(cur);
			if (vf.src.indexOf('autoplay=1') < 0) vf.src += '&autoplay=1';
			stage.appendChild(vf);
			vimeoMeta(cur).then(function (i) { if (g === gen) setMeta(cur.key, i.title, i.thumb); }, function () {});
			vimeoApi().then(function () {
				if (g !== gen) return;
				var P = new Vimeo.Player(vf), me = vm = { p: P, pos: 0, dur: 0, rate: 1, paused: true };
				P.on('timeupdate', function (d) { me.pos = d.seconds || 0; if (d.duration) me.dur = d.duration; });
				P.on('play', function () { me.paused = false; }); P.on('pause', function () { me.paused = true; });
				P.on('ended', function () { me.paused = true; if (g === gen) ended(); });
				P.on('playbackratechange', function (d) { me.rate = d.playbackRate || 1; if (g === gen && !holdOn && Math.abs(me.rate - W.vmSpeed(S.rate)) > 0.001) { S.rate = me.rate; save(); } syncSpeed(); });
				P.ready().then(function () {
					if (g !== gen) return;
					P.getDuration().then(function (d) { me.dur = d || 0; if (start && start < me.dur - 5) P.setCurrentTime(start).catch(function () {}); }).catch(function () {});
					if (Math.abs(S.rate - 1) > 0.001) setRate(S.rate);
				}).catch(function () {});
			}).catch(function (e) { if (g === gen) toast(e.message); });
			saveT = setInterval(remember, 5000);
		} else if (mode === 'embed') {
			var f = document.createElement('iframe'); if (S.priv) { f.setAttribute('credentialless', ''); try { f.credentialless = true; } catch (e) {} } f.src = cur.e;
			if (cur.k === 'x') f.src = cur.e + '&theme=dark';   // the stage is black: X's dark card instead of a white one f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = W.label(cur);
			stage.appendChild(f);
		} else {
			setStage('<div class="wt-empty"><b>This link can\'t be played here.</b><span>' + (cur.k === 'rumble' ? 'Rumble only lets other sites play its <em>Embed</em> link (on Rumble: Share, then Embed). ' : cur.k === 'odysee' ? 'That is an Odysee channel, not a video. ' : '') +
				'</span><a class="tu-btn tu-btn--primary" href="' + esc(cur.u) + '" target="_blank" rel="noopener">Open it on ' + esc(W.siteName(cur)) + ' ↗&#xFE0E;</a></div>');
		}
		syncSpeed(); paintCapOpt(); paintQ();
		if (S.cm) loadComments();
		if (S.pz !== false && !S.pzHint && !(finePtr && finePtr.matches) && /^(yt|hls|odysee|file|local|bitchute|xvid)$/.test(mode)) { S.pzHint = 1; save(); setTimeout(function () { toast('Tap the video to play / pause · pinch or double-tap to zoom'); }, 1500); }
	}
	function failed(text) {
		var stage = $('wt-stage');
		setStage('<div class="wt-empty"><b>' + esc(text) + '</b>' + (W.isLocal(cur) ? '<a class="tu-btn tu-btn--ghost" href="/convert-video" target="_blank" rel="noopener">Convert it to MP4 in the Video Converter ↗&#xFE0E;</a>' : '<a class="tu-btn tu-btn--ghost" href="' + esc(cur.u) + '" target="_blank" rel="noopener">Open it on ' + esc(W.siteName(cur)) + ' ↗&#xFE0E;</a>') +
			(S.i < S.q.length - 1 ? '<button type="button" class="tu-btn tu-btn--primary" data-act="next">Play the next one ⏭&#xFE0E;</button>' : '') + '</div>');
	}
	function ended() {
		if (cur && S.histOn !== false) { var p = position(); S.hist = W.touch(S.hist, cur, p ? p.dur : 0, p ? p.dur : 0); save(); }
		if (S.auto && S.i < S.q.length - 1) go(1);
		else { renderList(); toast(S.i < S.q.length - 1 ? 'Finished. Press ⏭ for the next one.' : 'That was the last one in Up next.'); }
	}
	function go(d) {
		var j = S.i + d; if (j < 0 || j >= S.q.length) { toast(d > 0 ? 'Nothing more in Up next' : 'This is the first one'); return; }
		play(S.q[j]);
	}
	var ytLoading = null;
	function ensureYT() {
		if (window.YT && window.YT.Player) return Promise.resolve();
		if (ytLoading) return ytLoading;
		ytLoading = new Promise(function (res, rej) {
			var prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = function () { if (prev) try { prev(); } catch (e) {} res(); };
			loadScript('https://www.youtube.com/iframe_api').catch(function () { ytLoading = null; rej(new Error('YouTube\'s player could not be loaded (a blocker may be stopping it).')); });
		});
		return ytLoading;
	}
	function showMeta() {
		var has = !!cur;
		$('wt-title').textContent = has ? W.label(cur) : '';
		$('wt-sub').textContent = has ? W.siteName(cur) + (W.isLocal(cur) && cur.sz ? ' · ' + W.size(cur.sz) : '') + (S.q.length > 1 ? ' · ' + (S.i + 1) + ' of ' + S.q.length + ' in Up next' : '') : '';
		var lo = has && W.isLocal(cur), o = $('wt-open'); o.hidden = !has || lo; if (has && !lo) o.href = cur.u;
		$('wt-copy').hidden = !has || lo; $('wt-star').hidden = !has;
		if (has) { var st = W.indexOf(S.saved, cur.key) >= 0; $('wt-star').textContent = st ? '★' : '☆'; $('wt-star').setAttribute('aria-pressed', String(st)); $('wt-star').title = st ? 'Remove from Saved' : 'Save for later'; }
		$('wt-prev').disabled = !has || S.i <= 0; $('wt-next').disabled = !has || S.i >= S.q.length - 1;
		if (has) document.title = W.label(cur) + ' · MES Watch';
	}

	/* ---------- speed ---------- */
	function setRate(r) {
		r = Math.round(Math.max(0.25, Math.min(W.SPEED_MAX, r)) * 100) / 100; S.rate = r; save();
		if (vid) { try { vid.playbackRate = r; } catch (e) {} if (r > 4 && Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('Above 4× most browsers turn the sound off'); } }
		if (vm) { vm.p.setPlaybackRate(W.vmSpeed(r)).catch(function () { if (Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('The owner of this Vimeo video has turned off speed control'); } }); if ((r < 0.5 || r > 2) && Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('Vimeo\'s player goes from 0.5× to 2×'); } }
		if (yt && yt.setPlaybackRate) { try { yt.setPlaybackRate(W.ytSpeed(r)); } catch (e) {} if (ytFast()) ytPost({ mesvs: 'rate', r: r }); else if (r > W.ytMax && Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('YouTube\'s embedded player stops at ' + W.ytMax + '×. Add the free MES Video Speed Controller (mes.fm/videospeed) to go up to 16× here.'); } }
		syncSpeed();
	}
	// 0.05 steps (snapped to the 0.05 grid so 1.07 goes to 1.10 / 1.05)
	function step(dir) {
		// start from the speed the player really uses (YouTube stops at 2x, Vimeo at 0.5x-2x), not a higher saved one
		var m = cur && W.mode(cur), base = m === 'yt' ? ytRate(S.rate) : m === 'vimeo' ? W.vmSpeed(S.rate) : S.rate;
		var q = base / 0.05, n = dir > 0 ? Math.floor(q + 1e-6) + 1 : Math.ceil(q - 1e-6) - 1;
		setRate(n * 0.05);
	}
	// press and hold = repeat (after 380 ms, then every 90 ms, faster after 1.5 s); the click that follows a press is swallowed,
	// so a keyboard Enter / Space (click with detail 0) still steps once
	function holdRepeat(el, test, fn) {
		var tmr = 0, t0 = 0, eat = false;
		function stop() { clearTimeout(tmr); tmr = 0; }
		function tick() { fn(test.btn); tmr = setTimeout(tick, Date.now() - t0 > 1500 ? 45 : 90); }
		el.addEventListener('pointerdown', function (e) {
			var b = test(e); if (!b || b.disabled || (e.button && e.button !== 0)) return;
			test.btn = b; stop(); eat = true; t0 = Date.now(); fn(b); tmr = setTimeout(tick, 380);
			try { b.setPointerCapture(e.pointerId); } catch (x) {}
		});
		['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { el.addEventListener(ev, stop); });
		el.addEventListener('click', function (e) { if (eat && e.detail !== 0 && test(e)) { eat = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
		el.addEventListener('contextmenu', function (e) { if (test(e)) e.preventDefault(); });
	}
	function syncSpeed() {
		var ok = cur && W.canSpeed(cur), shown = cur && W.mode(cur) === 'yt' ? ytRate(S.rate) : cur && W.mode(cur) === 'vimeo' ? W.vmSpeed(S.rate) : S.rate;
		$('wt-sv').textContent = shown.toFixed(2) + '×'; $('wt-speed').classList.toggle('wt-off', !ok);
		['wt-slower', 'wt-faster', 'wt-sv'].forEach(function (id) { $(id).disabled = !ok; });
		$('wt-speed').title = ok ? 'Speed: S slower, D faster, R normal' : 'This site\'s own player has its own speed setting';
		var sp = document.querySelector('#wt-stage .wt-spd');
		if (sp) { sp.hidden = !ok || spdGone || !!(WHOST && WHOST.outside && WHOST.outside(W.mode(cur))); sp.classList.toggle('wt-spdL', spdLeft()); placeSpd(); sp.querySelector('.wt-spdv').textContent = shown.toFixed(2) + '×'; }
		paintCC();
	}

	/* ---------- captions: our own CC button (YouTube's is out of reach while the picture is zoomed, or under the touch layer) ---------- */
	function ccAble() { var m = cur && W.mode(cur); return m === 'yt' || ((m === 'hls' || m === 'odysee' || m === 'file' || m === 'local' || m === 'bitchute' || m === 'xvid') && !!(vid && vid.textTracks && vid.textTracks.length)); }
	function paintCC() {
		var pip = $('wt-pip'); if (pip) pip.hidden = !(vid && document.pictureInPictureEnabled && vid.requestPictureInPicture);
		var on = !!S.cc, ok = ccAble() || canMakeCaps();
		[$('wt-cc')].concat([].slice.call(document.querySelectorAll('#wt-stage [data-c="cc"]'))).forEach(function (b) {
			if (!b) return; b.setAttribute('aria-pressed', String(on)); b.disabled = !ok;
			b.title = ok && !ccAble() ? 'No captions: make them with speech recognition in your browser' : ok ? (on ? 'Hide captions (Shift+C)' : 'Show captions / subtitles (Shift+C)') : 'This player has no captions the page can switch';
		});
	}
	function ccPick(say) {
		if (!yt || !yt.getOption) return;
		try {
			var tl = yt.getOption('captions', 'tracklist') || [], want = (navigator.language || 'en').slice(0, 2).toLowerCase(), t = null;
			if (!tl.length) { if (say) toast('No captions for this video (or YouTube has not sent them yet)'); return; }
			tl.forEach(function (x) { if (!t && String(x.languageCode || '').slice(0, 2).toLowerCase() === want) t = x; });
			t = t || tl[0]; yt.setOption('captions', 'track', { languageCode: t.languageCode });
			if (say) toast('Captions: ' + (t.displayName || t.languageName || t.languageCode));
		} catch (e) {}
	}
	/* YouTube turns captions on by itself (the choice of the last video, a video whose owner asks for them) and never says whether
	   they are showing: getOption('captions', 'track') names the language even when they are off, and its own CC button sends no
	   message. So S.cc is made true at the start of every video (ytCcStart, until the person touches YouTube's own buttons), and once
	   they have touched them our button asks "on or off?" instead of guessing (ytCcSure = false). */
	var ytCcSure = false, ytCcTill = 0;
	function ytCcSet() {
		if (!yt || !yt.setOption) return;
		try { if (S.cc) ccPick(false); else yt.setOption('captions', 'track', {}); } catch (e) {}
	}
	function ytCcStart() {
		if (Date.now() > ytCcTill) return;
		if (S.cc === undefined && !ytTouch()) return;   // a computer, and our button never used: YouTube's own CC button keeps its say
		ytCcSet(); ytCcSure = true;
	}
	function applyCC(quiet) {
		if (yt && yt.loadModule) {
			ytCcSure = true; ytCcTill = 0;
			try {
				if (S.cc) { yt.loadModule('captions'); var g = gen; setTimeout(function () { if (g === gen && S.cc) ccPick(!quiet); }, 700); }
				else yt.setOption('captions', 'track', {});
			} catch (e) {}
			return;
		}
		if (vid && vid.textTracks) {
			var tt = vid.textTracks, best = capTrack();
			for (var j = 0; j < tt.length; j++) if (tt[j] !== best) tt[j].mode = 'disabled';
			if (best) { best.mode = S.cc ? (vidFs() ? 'showing' : 'hidden') : 'disabled'; placeNative(best); }
			if (S.cc && !best && !quiet) toast('This video has no captions');
			paintCap();
		}
	}

	/* ---------- captions in our own <video> (3Speak, Odysee, files): drawn by the page in a box that can be dragged or placed
	   top / middle / bottom (Options -> Captions). 3Speak keeps its subtitles outside the video: translate.3speak.tv lists them
	   per video ({lang, cid} SRT files on IPFS), the same list 3Speak's own player reads. In the video element's own full screen
	   (iPhone, the player's ⛶ button) the browser draws them instead, at the same height (cue.line). */
	var CAP_LIST = ['https://translate.3speak.tv', 'https://3speak-translator.okinoko.io'];
	var CAP_FILE = ['https://ipfs-audio.3speak.tv/ipfs/', 'https://checker.3speak.tv/subtitle-proxy/', 'https://hotipfs-3speak-1.b-cdn.net/ipfs/'];
	var LANGS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', ru: 'Russian', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', ar: 'Arabic', hi: 'Hindi', nl: 'Dutch', pl: 'Polish', tr: 'Turkish', sv: 'Swedish', vi: 'Vietnamese', id: 'Indonesian', uk: 'Ukrainian', fa: 'Persian', th: 'Thai', tl: 'Filipino', ro: 'Romanian', cs: 'Czech', el: 'Greek', he: 'Hebrew', hu: 'Hungarian' };
	var capSrc = null;   // {g, list: [{lang, cid}], tracks: {lang: TextTrack}} for the 3Speak video playing now

	/* ---------- captions made here (speech recognition in the browser) ----------
	   For our own <video> players with no captions (X, BitChute, Odysee, plain files, files on this computer): the file is read
	   once (X's video.twimg.com and Odysee allow mes.fm to read it; the smallest X version is used), its sound decoded at 16 kHz
	   and turned into timed text by Whisper (transformers.js 3.7.6, same models and browser cache as mes.fm/transcript). Cues
	   are added to a TextTrack block by block, so they show while the rest is still being worked out. Nothing is uploaded. */
	var aiJob = null, aiAsr = null, aiAsrKey = '';
	var AI_TF = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';
	var AI_MODELS = { tiny: ['onnx-community/whisper-tiny', 'Fast', 40], base: ['onnx-community/whisper-base', 'Better', 80], small: ['onnx-community/whisper-small', 'Best (slow)', 250] };
	function canMakeCaps() {
		var m = cur && W.mode(cur);
		return !!(vid && /^(xvid|bitchute|odysee|file|local)$/.test(m || '') && !(vid.textTracks && vid.textTracks.length) && !aiJob);
	}
	function offerMakeCaps() {
		var o = $('wt-opts'); if (o && !o.open) o.open = true;
		paintCapOpt();
		var box = $('wt-capmake'); if (box) { box.hidden = false; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); var b = $('wt-capgo'); if (b) b.focus({ preventScroll: true }); }
		toast('This video has no captions: press "Make captions" to make them here');
	}
	function aiCapShow(t, f) {
		var st = $('wt-stage'); if (!st) return;
		var c = st.querySelector('.wt-capjob');
		if (!c) { c = document.createElement('div'); c.className = 'wt-capjob'; c.innerHTML = '<span></span><i><b></b></i><button type="button" title="Stop making captions">✕&#xFE0E;</button>'; c.querySelector('button').onclick = function () { if (aiJob) aiJob.cancel = true; }; ['pointerdown', 'dblclick', 'touchstart'].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); }); st.appendChild(c); }
		c.querySelector('span').textContent = t; c.querySelector('b').style.width = Math.round(Math.max(0, Math.min(1, f || 0)) * 100) + '%';
		var p = $('wt-capprog'); if (p) p.textContent = t;
	}
	function aiCapHide() { var c = document.querySelector('#wt-stage .wt-capjob'); if (c) c.remove(); }
	function aiBytes(it, mode, j) {
		var urlP;
		if (mode === 'local') return fileOf(it, true).then(function (f) { if (!f) throw new Error('The file is not open in this tab any more: drop it again.'); return f.arrayBuffer(); });
		if (mode === 'xvid') urlP = xGet(it).then(function (i) { var v = (i.variants || []).slice().sort(function (a, b) { return (a.br || 0) - (b.br || 0); })[0]; return (v && v.url) || i.url; });
		else urlP = Promise.resolve(vid && /^https?:/.test(vid.currentSrc || '') ? vid.currentSrc : '');
		return urlP.then(function (u) {
			if (!u) throw new Error('This video\'s file can\'t be read by the page.');
			return fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer' });
		}).then(function (r) {
			if (!r.ok) throw new Error('The video file answered ' + r.status + '.');
			var total = +r.headers.get('content-length') || 0;
			if (total > 700e6) throw new Error('The video file is too big (' + Math.round(total / 1e6) + ' MB) to read in the browser.');
			if (!r.body || !r.body.getReader) return r.arrayBuffer();
			var rd = r.body.getReader(), parts = [], got = 0;
			return (function pump() {
				return rd.read().then(function (x) {
					if (j.cancel) { try { rd.cancel(); } catch (e) {} throw new Error('Cancelled'); }
					if (x.done) { var out = new Uint8Array(got), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out.buffer; }
					parts.push(x.value); got += x.value.length;
					aiCapShow('Reading the video… ' + (got / 1e6).toFixed(0) + (total ? ' of ' + (total / 1e6).toFixed(0) : '') + ' MB', total ? 0.3 * got / total : 0.1);
					return pump();
				});
			})();
		});
	}
	function aiDecode(buf) {
		var C = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!C) return Promise.reject(new Error('This browser can\'t decode sound.'));
		var ctx = new C(1, 16000, 16000);
		return new Promise(function (res, rej) { var p = ctx.decodeAudioData(buf, res, function () { rej(new Error('No sound could be read from this video.')); }); if (p && p.then) p.then(res, function () { rej(new Error('No sound could be read from this video.')); }); }).then(function (ab) {
			var n = ab.length, out = new Float32Array(n), ch = ab.numberOfChannels;
			for (var c = 0; c < ch; c++) { var d = ab.getChannelData(c); for (var i = 0; i < n; i++) out[i] += d[i] / ch; }
			return out;
		});
	}
	function aiLoad(model, j) {
		var M = AI_MODELS[model] || AI_MODELS.base, dyn = new Function('u', 'return import(u)');
		var gpuP = navigator.gpu ? navigator.gpu.requestAdapter().then(function (a) { return !!a; }, function () { return false; }) : Promise.resolve(false);
		return gpuP.then(function (gpu) {
			var key = M[0] + (gpu ? '|gpu' : '|cpu'); if (aiAsr && aiAsrKey === key) return aiAsr;
			aiCapShow('Loading speech recognition…', 0.3);
			return dyn(AI_TF).catch(function () { return dyn('https://unpkg.com/@huggingface/transformers@3.7.6/dist/transformers.min.js'); }).then(function (T) {
				var files = {}, cb = function (p) { if (j.cancel || p.status !== 'progress' || !p.file) return; files[p.file] = [p.loaded || 0, p.total || 0]; var a = 0, b = 0; for (var k in files) { a += files[k][0]; b += files[k][1]; } aiCapShow('Downloading the speech model (once; your browser keeps it)… ' + (a / 1e6).toFixed(0) + (b ? ' of ' + (b / 1e6).toFixed(0) : '') + ' MB', 0.3 + (b ? 0.1 * a / b : 0)); };
				var cpu = { device: 'wasm', dtype: 'q8', progress_callback: cb };
				var opts = gpu ? { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback: cb } : cpu;
				return T.pipeline('automatic-speech-recognition', M[0], opts).catch(function (e) { if (!gpu) throw e; key = M[0] + '|cpu'; return T.pipeline('automatic-speech-recognition', M[0], cpu); });
			}).then(function (p) { aiAsr = p; aiAsrKey = key; p.__gpu = /gpu/.test(key); return p; });
		});
	}
	function aiFmt(s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60), x = s % 60; return m + ':' + (x < 10 ? '0' : '') + x; }
	function makeCaps() {
		if (aiJob || !canMakeCaps()) return;
		var it = cur, g = gen, mode = W.mode(it), j = aiJob = { cancel: false, cues: [] }, model = S.capModel || 'base';
		paintCC(); paintCapOpt(); $('wt-capgo').disabled = true;
		var stop = function () { if (j.cancel || g !== gen) throw new Error('Cancelled'); };
		aiCapShow('Reading the video…', 0);
		aiBytes(it, mode, j).then(function (buf) { stop(); aiCapShow('Getting the sound out of the video…', 0.3); return aiDecode(buf); }).then(function (audio) {
			stop(); var total = audio.length / 16000;
			if (total < 1) throw new Error('There is almost no sound in this video.');
			return aiLoad(model, j).then(function (p) {
				stop();
				var tr = vid.addTextTrack('subtitles', 'Made here (speech recognition)', ''); tr.mode = 'disabled'; tr.__mes = 1; tr.addEventListener('cuechange', paintCap); j.track = tr;
				var size = 60, ov = 5, s0 = 0, i = 0, t0 = Date.now(), blocks = [];
				while (s0 < total) { var e = Math.min(total, s0 + size); blocks.push({ s: Math.max(0, s0 - (blocks.length ? ov : 0)), e: e, from: blocks.length ? s0 - ov / 2 : 0, to: e >= total ? Infinity : e - ov / 2 }); s0 = e; }
				return (function next() {
					stop(); if (i >= blocks.length) return;
					var b = blocks[i++], done = b.s / total, el = (Date.now() - t0) / 1000, left = done > 0 ? el / done * (1 - done) : 0;
					aiCapShow('Listening (' + (p.__gpu ? 'graphics card' : 'processor') + ')… ' + aiFmt(b.s) + ' of ' + aiFmt(total) + (left ? ' · about ' + aiFmt(left) + ' left' : ''), 0.4 + 0.6 * done);
					return new Promise(function (r) { setTimeout(r, 30); }).then(function () {
						return p(audio.subarray(Math.floor(b.s * 16000), Math.floor(b.e * 16000)), { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
					}).then(function (r) {
						stop();
						(r.chunks || []).forEach(function (c) {
							var ts = c.timestamp || [0, null], st = (ts[0] || 0) + b.s, en = ts[1] != null ? ts[1] + b.s : st + 3, tx = String(c.text || '').trim();
							if (!tx || /^\[?\(?(music|blank_audio|silence|applause)\)?\]?$/i.test(tx) || st < b.from || st >= b.to || en <= st) return;
							j.cues.push({ s: st, e: en, t: tx });
							try { tr.addCue(new (window.VTTCue || window.TextTrackCue)(st, en, tx)); } catch (x) {}
						});
						if (j.cues.length && !j.shown) { j.shown = true; S.cc = true; save(); applyCC(true); paintCC(); paintCapOpt(); }
						return next();
					});
				})();
			});
		}).then(function () {
			if (!j.cues.length) throw new Error('No speech was found in this video.');
			toast('Captions ready'); aiCapHide();
		}).catch(function (e) {
			aiCapHide();
			if (!/Cancelled/.test(e && e.message)) toast((e && e.message) || 'Captions could not be made');
			else if (g === gen && j.cues.length) toast('Stopped: the captions made so far stay');
		}).then(function () {
			if (aiJob === j) aiJob = null;
			if (g === gen) { $('wt-capgo').disabled = false; var pp = $('wt-capprog'); if (pp) pp.textContent = j.cues.length ? j.cues.length + ' captions made' : ''; $('wt-capsrt').hidden = !j.cues.length; aiLast = j; paintCC(); paintCapOpt(); }
		});
	}
	var aiLast = null;
	function aiSrt() {
		if (!aiLast || !aiLast.cues.length) return;
		var t = function (s) { var ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, x = Math.floor(ms / 1000) % 60, r = ms % 1000; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x + ',' + ('00' + r).slice(-3); };
		var txt = aiLast.cues.map(function (c, i) { return (i + 1) + '\n' + t(c.s) + ' --> ' + t(c.e) + '\n' + c.t + '\n'; }).join('\n');
		var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = String((cur && cur.t) || 'captions').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80).trim() + '.srt';
		document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
	}
	function langName(l) { l = String(l || ''); return LANGS[l.slice(0, 2).toLowerCase()] || l || 'Captions'; }
	function firstOk(urls, kind) {
		var i = 0;
		function next() { if (i >= urls.length) return Promise.reject(new Error('no ' + kind)); var u = urls[i++];
			return fetch(u, { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error(r.status); return kind === 'json' ? r.json() : r.text(); }).catch(next); }
		return next();
	}
	function speakSubs(info, g) {
		if (!info.owner || !info.vp) return;
		var path = '/subtitles/' + encodeURIComponent(info.owner) + '/' + encodeURIComponent(info.vp);
		firstOk(CAP_LIST.map(function (b) { return b + path; }), 'json').then(function (list) {
			if (g !== gen || !vid || !Array.isArray(list)) return;
			list = list.filter(function (x) { return x && /^[\w-]{2,12}$/.test(x.lang) && /^[\w]{20,80}$/.test(x.cid); });
			if (!list.length) return;
			capSrc = { g: g, list: list, tracks: {} };
			var want = S.capLang || (navigator.language || 'en').slice(0, 2), pick = list.filter(function (x) { return x.lang === want; })[0] || list.filter(function (x) { return x.lang === 'en'; })[0] || list[0];
			return speakTrack(pick.lang, g, true);
		}).catch(function () {}).then(function () { if (g === gen) { paintCC(); paintCapOpt(); } });
	}
	function speakTrack(lang, g, quiet) {
		if (!capSrc || capSrc.g !== g || !vid) return Promise.resolve();
		if (capSrc.tracks[lang]) { capSrc.cur = lang; applyCC(true); paintCapOpt(); return Promise.resolve(); }
		var it = capSrc.list.filter(function (x) { return x.lang === lang; })[0]; if (!it) return Promise.resolve();
		return firstOk(CAP_FILE.map(function (b) { return b + it.cid; }), 'text').then(function (txt) {
			if (g !== gen || !vid || !capSrc) return;
			var cues = W.parseSubs(txt); if (!cues.length) throw new Error('empty');
			var tr = vid.addTextTrack('subtitles', langName(lang), lang);
			tr.mode = 'disabled';
			cues.forEach(function (c) { try { tr.addCue(new (window.VTTCue || window.TextTrackCue)(c.s, c.e, c.t)); } catch (e) {} });
			tr.__mes = 1; tr.addEventListener('cuechange', paintCap);
			capSrc.tracks[lang] = tr; capSrc.cur = lang;
			applyCC(true); paintCC(); paintCapOpt();
		}).catch(function () { if (!quiet && g === gen) toast('Those captions could not be loaded'); });
	}
	// the text track the overlay reads: the chosen 3Speak language, else the video's own track in the person's language
	function capTrack() {
		if (!vid || !vid.textTracks) return null;
		if (capSrc && capSrc.g === gen && capSrc.cur && capSrc.tracks[capSrc.cur]) return capSrc.tracks[capSrc.cur];
		var tt = vid.textTracks, best = null, want = (S.capLang || navigator.language || 'en').slice(0, 2);
		for (var i = 0; i < tt.length; i++) if (/subtitles|captions/.test(tt[i].kind) && (!best || String(tt[i].language).slice(0, 2) === want)) best = tt[i];
		if (best && !best.__mesw) { best.__mesw = 1; best.addEventListener('cuechange', paintCap); }
		return best;
	}
	function vidFs() { return !!vid && (document.fullscreenElement === vid || document.webkitFullscreenElement === vid || !!vid.webkitDisplayingFullscreen); }
	function placeNative(tr) {
		var c = W.capPlace(S.cap), cues = tr && tr.cues; if (!cues) return;
		for (var i = 0; i < cues.length; i++) { try { cues[i].snapToLines = false; cues[i].line = c.y; cues[i].position = c.x; cues[i].align = 'center'; } catch (e) {} }
	}
	document.addEventListener('fullscreenchange', function () { if (vid) applyCC(true); });
	document.addEventListener('webkitfullscreenchange', function () { if (vid) applyCC(true); });
	function capBox() {
		var st = $('wt-stage'); if (!st) return null;
		var b = st.querySelector('.wt-cap');
		if (!b) {
			b = document.createElement('div'); b.className = 'wt-cap'; b.hidden = true; b.title = 'Drag to move the captions (Options -> Captions for top / middle / bottom)';
			b.innerHTML = '<span class="wt-capt"></span>'; st.appendChild(b); capDrag(b);
		}
		return b;
	}
	var CAP_K = { s: 0.042, m: 0.056, l: 0.072, xl: 0.092 };
	function paintCap() {
		var b = capBox(); if (!b) return;
		var tr = vid && S.cc && !vidFs() ? capTrack() : null, txt = '';
		if (tr && tr.activeCues) for (var i = 0; i < tr.activeCues.length; i++) txt += (txt ? '\n' : '') + String(tr.activeCues[i].text || '').replace(/<[^>]*>/g, '');
		b.hidden = !txt;
		if (!txt) return;
		var c = W.capPlace(S.cap), st = $('wt-stage'), h = st.clientHeight || 300;
		b.style.top = c.y + '%'; b.style.left = c.x + '%';
		b.style.fontSize = Math.max(12, Math.round(h * CAP_K[c.sz])) + 'px';
		var t = b.firstChild; if (t.textContent !== txt) t.textContent = txt;
	}
	window.addEventListener('resize', function () { if (vid) paintCap(); });
	function capDrag(b) {
		var d = null;
		b.addEventListener('pointerdown', function (e) {
			if (e.button) return; e.preventDefault(); e.stopPropagation();
			var r = $('wt-stage').getBoundingClientRect(), c = W.capPlace(S.cap);
			d = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cx: c.x, cy: c.y, w: r.width, h: r.height, moved: false };
			try { b.setPointerCapture(e.pointerId); } catch (x) {} b.classList.add('wt-capdrag');
		});
		b.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id) return;
			var dx = e.clientX - d.x0, dy = e.clientY - d.y0; if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
			S.cap = W.capPlace({ x: d.cx + dx / d.w * 100, y: d.cy + dy / d.h * 100, sz: (S.cap || {}).sz });
			// a small pull towards the middle line so it is easy to keep the box centred
			if (Math.abs(S.cap.x - 50) < 2.5) S.cap.x = 50;
			paintCap();
		});
		function end(e) { if (!d || (e && e.pointerId !== d.id)) return; d = null; b.classList.remove('wt-capdrag'); save(); paintCapOpt(); var tr = capTrack(); if (tr) placeNative(tr); }
		b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
		b.addEventListener('click', function (e) { e.stopPropagation(); });
		b.addEventListener('dblclick', function (e) { e.stopPropagation(); S.cap = W.capPlace({ sz: (S.cap || {}).sz }); save(); paintCap(); paintCapOpt(); });
	}
	/* Options -> Captions: language (3Speak's list or the video's tracks), where, size */
	function paintCapOpt() {
		var box = $('wt-capopt'); if (!box) return;
		var c = W.capPlace(S.cap), pos = W.capName(c.y), m = cur && W.mode(cur), own = /^(hls|odysee|file|local|bitchute|xvid)$/.test(m || '');
		[].forEach.call(box.querySelectorAll('[data-cpos]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.cpos === pos)); });
		[].forEach.call(box.querySelectorAll('[data-csz]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.csz === c.sz)); });
		var sel = $('wt-caplang'), opts = [];
		if (own && capSrc && capSrc.g === gen) opts = capSrc.list.map(function (x) { return [x.lang, langName(x.lang) + ' (3Speak)']; });
		else if (own && vid && vid.textTracks) for (var i = 0; i < vid.textTracks.length; i++) { var t = vid.textTracks[i]; if (!t.__mes && /subtitles|captions/.test(t.kind)) opts.push([t.language || String(i), t.label || langName(t.language)]); }
		sel.innerHTML = opts.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
		$('wt-caplrow').hidden = opts.length < 2;
		$('wt-capmake').hidden = !canMakeCaps() && !aiJob;
		var curL = capSrc && capSrc.g === gen ? capSrc.cur : (capTrack() || {}).language; if (curL) sel.value = curL;
		$('wt-capnote').textContent = m === 'yt' ? 'YouTube draws its own captions inside its player, where this page can\'t move them. On a computer you can drag them with the mouse inside the picture (zoom at 100%); size and colour are in YouTube\'s ⚙ → Subtitles → Options.'
			: (m === 'embed' || m === 'vimeo') ? W.siteName(cur) + '\'s own player draws its captions; this page can\'t move them.'
			: 'Drag the captions on the picture to put them anywhere; double-click them to put them back at the bottom.';
	}
	(function () {
		var box = $('wt-capopt'); if (!box) return;
		box.addEventListener('click', function (e) {
			var b = e.target.closest('[data-cpos],[data-csz]'); if (!b) return;
			var c = W.capPlace(S.cap);
			if (b.dataset.cpos) { c.y = W.CAP_Y[b.dataset.cpos]; c.x = 50; } else c.sz = b.dataset.csz;
			S.cap = c; save(); paintCap(); paintCapOpt(); var tr = capTrack(); if (tr) placeNative(tr);
		});
		$('wt-caplang').onchange = function () {
			var l = this.value; S.capLang = l; save();
			if (capSrc && capSrc.g === gen) { if (!S.cc) { S.cc = true; save(); } speakTrack(l, gen, false); }
			else applyCC(false);
			paintCC();
		};
	})();
	function toggleCC(e) {
		if (yt && !ytCcSure && e && e.currentTarget) { ccAsk(e.currentTarget); return; }
		toggleCC1();
	}
	function ccAsk(btn) {
		var m = $('wt-lmenu'); if (!m.hidden) { closeMenu(); return; }
		m.innerHTML = '<b>YouTube captions</b><button type="button" role="menuitem" data-cc="0">Turn captions off</button><button type="button" role="menuitem" data-cc="1">Turn captions on</button>';
		[].forEach.call(m.querySelectorAll('[data-cc]'), function (b) { b.onclick = function () { S.cc = b.dataset.cc === '1'; save(); applyCC(false); paintCC(); closeMenu(); if (!S.cc) toast('Captions off'); }; });
		openMenu(btn);
	}
	function toggleCC1() { if (!ccAble() && canMakeCaps()) { offerMakeCaps(); return; } if (!ccAble()) { toast('This player has no captions the page can switch'); return; } S.cc = !S.cc; save(); applyCC(false); paintCC(); if (!S.cc) toast('Captions off'); }
	$('wt-cc').onclick = toggleCC;
	$('wt-pip').onclick = function () { if (!vid) return; (document.pictureInPictureElement ? document.exitPictureInPicture() : (function (v) { v.disablePictureInPicture = false; v.addEventListener('leavepictureinpicture', function () { v.disablePictureInPicture = true; }, { once: true }); return v.requestPictureInPicture(); })(vid)).catch(function () { toast('Picture-in-picture is not available for this video'); }); };
	$('wt-capgo').onclick = makeCaps; $('wt-capsrt').onclick = aiSrt;
	$('wt-capmodel').value = S.capModel || 'base'; $('wt-capmodel').onchange = function () { S.capModel = this.value; save(); };
	$('wt-slower').onclick = function () { step(-1); };
	$('wt-faster').onclick = function () { step(1); };
	holdRepeat($('wt-speed'), function (e) { return e.target.closest && e.target.closest('#wt-slower, #wt-faster'); }, function (b) { step(b.id === 'wt-faster' ? 1 : -1); });
	$('wt-sv').onclick = function () { setRate(1); };

	/* ---------- adding links ---------- */
	var taking = false;
	function take(then) {
		if (taking) return;
		var r = W.parseMany($('wt-in').value);
		if (r.channels.length) { r.channels.forEach(function (ch, i) { addChannel(ch, i === r.channels.length - 1); }); if (!r.items.length && !r.playlists.length) { $('wt-in').value = ''; grow(); msg(r.channels.length === 1 ? 'Channel added: its newest videos are below.' : r.channels.length + ' channels added.'); return; } }
		if (!r.items.length && !r.playlists.length) { msg(r.errors.length ? r.errors[0].reason : 'Paste a video link first.'); return; }
		var skipped = r.errors.length ? r.errors.length + ' link' + (r.errors.length > 1 ? 's' : '') + ' skipped (not a web link).' : '';
		msg(skipped); $('wt-in').value = ''; grow();
		if (!r.playlists.length) { then(r.items); return; }
		taking = true; msg('Getting the playlist from YouTube…');
		var all = r.items.slice(), bad = 0, made = [];
		r.playlists.reduce(function (pr, id) {
			return pr.then(function () { return ytPlaylist(id).then(function (pl) {
				all = W.add(all, pl.items);
				// keep it under My playlists (refresh the one imported before, if any)
				var old = S.lists.filter(function (l) { return l.src === id; })[0];
				if (old) { old.items = pl.items; if (pl.title) old.name = pl.title; } else { var nl = W.newList(pl.title || 'YouTube playlist', pl.items); nl.src = id; S.lists.unshift(nl); }
				made.push(pl.title || 'playlist');
			}, function () { bad++; }); });
		}, Promise.resolve()).then(function () {
			taking = false; save();
			msg((made.length ? 'Added "' + made.join('", "') + '" to My playlists. ' : '') + (bad ? bad + ' playlist' + (bad > 1 ? 's' : '') + ' could not be read (private: sign in with Google under My playlists to bring in your own; or a blocker stopped YouTube). ' : '') + skipped);
			if (all.length) then(all); else renderList();
		});
	}
	/* a YouTube playlist's video ids, from YouTube's own player (getPlaylist: up to 200), title from oEmbed */
	function ytPlaylist(id) {
		return ensureYT().then(function () {
			return new Promise(function (res, rej) {
				var box = document.createElement('div'), h = document.createElement('div'), done = false, pl;
				box.style.cssText = 'position:fixed;left:-10000px;top:0;width:320px;height:180px;overflow:hidden;'; box.setAttribute('aria-hidden', 'true');
				box.appendChild(h); document.body.appendChild(box);
				var to = setTimeout(function () { fin(null); }, 20000);
				function fin(ids) {
					if (done) return; done = true; clearTimeout(to); try { pl.destroy(); } catch (e) {} box.remove();
					if (!ids || !ids.length) { rej(new Error('no list')); return; }
					var items = ids.map(function (v) { return W.item('https://www.youtube.com/watch?v=' + v); }).filter(function (x) { return !x.err; });
					fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/playlist?list=' + id), { credentials: 'omit' })
						.then(function (r) { return r.ok ? r.json() : null; }, function () { return null; })
						.then(function (j) { res({ title: (j && j.title) || '', items: items }); });
				}
				pl = new YT.Player(h, { host: 'https://www.youtube-nocookie.com', width: 320, height: 180,
					playerVars: { listType: 'playlist', list: id, autoplay: 0, mute: 1, playsinline: 1 },
					events: {
						onReady: function () { var n = 0; (function poll() { var ids = null; try { ids = pl.getPlaylist(); } catch (e) {} if (ids && ids.length) return fin(ids); if (++n > 60) return fin(null); setTimeout(poll, 250); })(); },
						onError: function () { fin(null); }
					} });
			});
		});
	}
	$('wt-form').addEventListener('submit', function (e) {
		e.preventDefault();
		take(function (items) {
			var at = Math.max(0, S.i + 1), fresh = items.filter(function (x) { return W.indexOf(S.q, x.key) < 0; });
			S.q = S.q.slice(); Array.prototype.splice.apply(S.q, [at, 0].concat(fresh));
			play(items[0]); setTab('q');
		});
	});
	$('wt-qadd').onclick = function () { take(function (items) { queueAdd(items); save(); setTab('q'); showMeta(); toast(addedSay(items)); }); };
	$('wt-sadd').onclick = function () { take(function (items) { S.saved = W.add(S.saved, items, true); save(); setTab('saved'); toast(items.length === 1 ? 'Saved for later' : items.length + ' saved for later'); }); };
	function grow() { var t = $('wt-in'); t.style.height = ''; if (!t.value) return; t.style.height = 'auto'; t.style.height = Math.min(Math.max(t.scrollHeight + 2, t.offsetHeight), 200) + 'px'; }
	$('wt-in').addEventListener('input', grow);
	$('wt-in').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('wt-form').requestSubmit ? $('wt-form').requestSubmit() : $('wt-play').click(); } });

	/* ---------- Latest from: the two MES channels + the person's own (any YouTube channel, through /api/yt-latest) ---------- */
	var latestCh = null, latestCache = {};
	function latestOf(ch) {
		return latestCache[ch] || (latestCache[ch] = fetch('https://mes.fm/api/yt-latest?ch=' + encodeURIComponent(ch)).then(function (r) { if (!r.ok) throw new Error(r.status === 400 ? 'That is not a YouTube channel link.' : 'YouTube did not answer.'); return r.json(); }));
	}
	function chPath(ch, id) { return ch === 'mes' || ch === 'mestruth' ? '@' + ch : /^@/.test(ch) ? ch : 'channel/' + (id || ch); }
	function renderChans() {
		$('wt-mychans').innerHTML = S.chans.map(function (c) {
			return '<span class="wt-chipw"><button type="button" class="wt-chip" data-ch="' + esc(c.k) + '" aria-pressed="' + (latestCh === c.k) + '">' + esc(c.n || c.k) + '</button><button type="button" class="wt-chipx" data-chx="' + esc(c.k) + '" title="Remove ' + esc(c.n || c.k) + '" aria-label="Remove ' + esc(c.n || c.k) + '">×</button></span>';
		}).join('');
		document.querySelectorAll('#wt-chans .wt-chip[data-ch]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.ch === latestCh)); });
	}
	function addChannel(ch, open) {
		var known = ch === 'mes' || ch === 'mestruth' || S.chans.some(function (c) { return c.k === ch; });
		if (!known) { S.chans = S.chans.concat([{ k: ch, n: '' }]).slice(-30); save(); }
		renderChans();
		if (open) showLatest(ch, true);
	}
	function showLatest(ch, force) {
		var box = $('wt-latest');
		if (latestCh === ch && !force) { latestCh = null; box.hidden = true; renderChans(); return; }
		latestCh = ch; box.hidden = false; box.innerHTML = '<p class="wt-loading">Loading…</p>'; renderChans();
		latestOf(ch).then(function (j) {
			if (latestCh !== ch) return;
			var c = S.chans.filter(function (x) { return x.k === ch; })[0];
			if (c && j.title && c.n !== j.title) { c.n = j.title; save(); renderChans(); }
			var name = j.title || (c && c.n) || ch, all = j.items || [], nShort = all.filter(function (v) { return v.short; }).length;
			var items = all.filter(function (v) { return S.shorts || !v.short; }).map(function (v) { var it = W.item('https://www.youtube.com/watch?v=' + v.id); it.t = v.title; return it; });
			box.innerHTML = '<div class="wt-lhead"><b>' + esc(name) + ' · ' + items.length + ' newest</b><span class="wt-lbtns">' +
				(nShort ? '<label class="wt-check"><input type="checkbox" data-lshorts' + (S.shorts ? ' checked' : '') + '> Shorts (' + nShort + ')</label>' : '') +
				(items.length ? '<button type="button" class="tu-btn tu-btn--ghost" data-lall>+ Add all to Up next</button><button type="button" class="tu-btn tu-btn--ghost" data-lsave>Save as a playlist</button>' : '') +
				'<a class="tu-btn tu-btn--ghost" href="https://www.youtube.com/' + esc(chPath(ch, j.id)) + '/videos" target="_blank" rel="noopener">All videos ↗&#xFE0E;</a></span></div>' +
				(items.length ? '<div class="wt-lgrid">' + items.map(function (it, i) { return '<button type="button" class="wt-lcard" data-li="' + i + '"><img alt="" loading="lazy" src="' + esc(it.th) + '"><span>' + esc(it.t) + '</span></button>'; }).join('') + '</div>' : '<p class="wt-loading">' + (nShort ? 'Only Shorts lately: tick Shorts to see them.' : 'No videos found.') + '</p>');
			box.onclick = function (e) {
				var cd = e.target.closest('[data-li]'); if (cd) { play(items[+cd.dataset.li]); setTab('q'); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
				if (e.target.closest('[data-lall]')) { S.q = W.add(S.q, items); save(); setTab('q'); showMeta(); toast(items.length + ' added to Up next'); }
				if (e.target.closest('[data-lsave]')) { var l = W.newList(name + ' (newest)', items); S.lists.unshift(l); save(); openList = l.id; setTab('lists'); toast('Saved under My playlists'); }
			};
			box.onchange = function (e) { if (e.target.matches('[data-lshorts]')) { S.shorts = e.target.checked; save(); showLatest(ch, true); } };
		}).catch(function (e) { delete latestCache[ch]; if (latestCh === ch) box.innerHTML = '<p class="wt-loading">' + esc((e && e.message) || 'Could not load the list right now.') + '</p>'; });
	}
	$('wt-chans').addEventListener('click', function (e) {
		var x = e.target.closest('[data-chx]');
		if (x) { var k = x.dataset.chx; S.chans = S.chans.filter(function (c) { return c.k !== k; }); save(); if (latestCh === k) { latestCh = null; $('wt-latest').hidden = true; } renderChans(); return; }
		var b = e.target.closest('.wt-chip[data-ch]'); if (b) showLatest(b.dataset.ch);
	});
	$('wt-chadd').onclick = function () {
		var t = prompt('Paste a YouTube channel link, or its @handle:', '@'); if (!t) return;
		var ch = W.channelRef(t.trim()) || W.channelRef('@' + t.trim().replace(/^@/, ''));
		if (!ch) { toast('That is not a YouTube channel link or @handle'); return; }
		addChannel(ch, true);
	};
	renderChans();

	/* ---------- lists ---------- */
	function setTab(t) { if (t !== S.tab || t === 'lists') { selMode = false; sel = {}; selAnchor = null; } if (t !== 'lists') openList = null; S.tab = t; save(); document.querySelectorAll('.wt-tab').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === t)); }); renderList(); }
	document.querySelectorAll('.wt-tab').forEach(function (b) { b.onclick = function () { setTab(b.dataset.tab); }; });
	function listOf(t) { if (t === 'lists') { var l = openList && W.findList(S.lists, openList); return l ? l.items : S.lists; } return t === 'saved' ? S.saved : t === 'hist' ? S.hist : S.q; }
	function inList() { return S.tab === 'lists' && openList && W.findList(S.lists, openList); }
	/* the Up next list beside the picture (Fill window / full screen with the side panel showing) */
	function renderPq() {
		var box = $('wt-pq'); if (!box) return;
		$('wt-pqn').textContent = S.q.length;
		var L = S.q, ci = cur ? W.indexOf(L, cur.key) : -1;
		$('wt-pql').innerHTML = !L.length ? '<p class="wt-none">Up next is empty.</p>' : L.map(function (it, i) {
			var h = histRec(it), sub = W.siteName(it) + (h && h.dur ? ' · ' + (W.done(h) ? 'watched' : W.fmt(h.pos) + ' / ' + W.fmt(h.dur)) : '');
			return '<button type="button" class="wt-pqi' + (i === ci ? ' wt-cur' : '') + '" data-pq="' + i + '"' + (i === ci ? ' aria-current="true"' : '') + '>' +
				'<span class="wt-pqth">' + (it.th ? '<img alt="" loading="lazy" src="' + esc(it.th) + '">' : '') + (i === ci ? '<i>▶&#xFE0E;</i>' : '') + '</span>' +
				'<span class="wt-pqt"><b>' + esc(W.label(it)) + '</b><small>' + esc(sub) + '</small></span></button>';
		}).join('');
		if (ci >= 0 && !box._userScroll) { var el = $('wt-pql').children[ci]; if (el) requestAnimationFrame(function () { var l = $('wt-pql'); l.scrollTop = Math.max(0, el.offsetTop - l.offsetTop - l.clientHeight / 2 + el.offsetHeight / 2); }); }
	}
	$('wt-pql').addEventListener('click', function (e) { var b = e.target.closest('[data-pq]'); if (!b) return; var it = S.q[+b.dataset.pq]; if (it) play(it); });
	$('wt-pql').addEventListener('scroll', function () { var box = $('wt-pq'); box._userScroll = true; clearTimeout(box._us); box._us = setTimeout(function () { box._userScroll = false; }, 4000); }, { passive: true });
	$('wt-pqup').onclick = function () { $('wt-pql').scrollBy({ top: -$('wt-pql').clientHeight * 0.8, behavior: 'smooth' }); };
	$('wt-pqdn').onclick = function () { $('wt-pql').scrollBy({ top: $('wt-pql').clientHeight * 0.8, behavior: 'smooth' }); };

	/* undo for removals: a copy of the lists from just before, put back as it was */
	function snap() { return JSON.stringify({ q: S.q, saved: S.saved, hist: S.hist, lists: S.lists }); }
	function undoTo(copyOf, what) {
		toast(what, function () {
			var d = JSON.parse(copyOf), ck = cur && cur.key;
			S.q = d.q; S.saved = d.saved; S.hist = d.hist; S.lists = d.lists;
			S.i = ck ? W.indexOf(S.q, ck) : -1; if (S.i >= 0) cur = S.q[S.i];
			if (openList && !W.findList(S.lists, openList)) openList = null;
			save(); renderList(); showMeta(); toast('Put back');
		});
	}

	var selMode = false, sel = {}, selAnchor = null, shownKeys = [];
	var rlT = 0; function renderListSoon() { clearTimeout(rlT); rlT = setTimeout(renderList, 60); }
	function renderList() {
		renderPq();
		$('wt-nq').textContent = S.q.length; $('wt-ns').textContent = S.saved.length; $('wt-nh').textContent = S.hist.length; $('wt-nl').textContent = S.lists.length;
		var L = listOf(S.tab), box = $('wt-list'), now = Date.now(), ol = inList();
		$('wt-lnew').hidden = S.tab === 'hist' || !!ol;
		$('wt-lnew').textContent = S.tab === 'saved' ? '💾\uFE0E Save Saved as a playlist' : S.tab === 'q' ? '💾\uFE0E Save Up next as a playlist' : '+ New playlist from Up next';
		var yb = $('wt-ytacct'), ytOn = S.tab === 'lists' && !ol; if (yb) { if (ytOn && yb.hidden && ytApi && ytApi.shown) ytApi.shown(); yb.hidden = !ytOn; } $('wt-histwrap').hidden = S.tab !== 'hist'; $('wt-histon').checked = S.histOn !== false;
		$('wt-qopts').hidden = S.tab !== 'q'; [].forEach.call($('wt-qopts').querySelectorAll('[data-qat]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.qat === (S.qAt || 'end'))); }); [].forEach.call($('wt-qopts').querySelectorAll('[data-qrev]'), function (b) { b.setAttribute('aria-pressed', String((b.dataset.qrev === '1') === !!S.qRev)); });
		var listIdx = S.tab === 'lists' && !ol; if (listIdx || !L.length) selMode = false;
		$('wt-selbtn').hidden = listIdx || !L.length; $('wt-selbtn').setAttribute('aria-pressed', String(selMode)); $('wt-selbtn').innerHTML = selMode ? '✓\uFE0E Done picking' : '☑\uFE0E Select'; $('wt').classList.toggle('wt-selmode', selMode);
		paintBulk(L);
		if (S.tab === 'lists' && !ol) {
			$('wt-share').hidden = true; $('wt-clear').hidden = true;
			box.innerHTML = !S.lists.length ? '<p class="wt-none">No playlists yet. Paste a YouTube playlist link above, press <b>+ List</b> under a video, or make one from Up next.</p>' :
				S.lists.map(function (l, i) {
					var th = (l.items.filter(function (x) { return x.th; })[0] || {}).th;
					return '<div class="wt-row" data-i="' + i + '"><button type="button" class="wt-rmain" data-act="lopen" aria-label="Open ' + esc(l.name) + '">' +
						'<span class="wt-th">' + (th ? '<img alt="" loading="lazy" src="' + esc(th) + '">' : '<span class="wt-thx">Playlist</span>') + '<span class="wt-lcount">' + l.items.length + '</span></span>' +
						'<span class="wt-rtx"><b>' + esc(l.name) + '</b><small>' + l.items.length + ' video' + (l.items.length === 1 ? '' : 's') + (l.src ? ' · from YouTube' : '') + '</small></span></button>' +
						'<span class="wt-racts"><button type="button" class="wt-b" data-act="lplay" title="Play all (replaces Up next)" aria-label="Play all">▶&#xFE0E;</button>' +
						'<button type="button" class="wt-b" data-act="lqueue" title="Add all to Up next" aria-label="Add all to Up next">+</button>' +
						'<button type="button" class="wt-b" data-act="lren" title="Rename" aria-label="Rename">✎&#xFE0E;</button>' +
						'<button type="button" class="wt-b" data-act="lshare" title="Copy a link to this playlist" aria-label="Copy link">🔗&#xFE0E;</button>' +
						'<button type="button" class="wt-b" data-act="ldel" title="Delete this playlist" aria-label="Delete">✕</button></span></div>';
				}).join('');
			return;
		}
		var head = ol ? '<div class="wt-lback"><button type="button" class="wt-b" data-lback>← My playlists</button><b>' + esc(ol.name) + '</b><button type="button" class="wt-b" data-lplayall>▶&#xFE0E; Play all</button></div>' : '';
		if (!L.length) { box.innerHTML = head + '<p class="wt-none">' + (ol ? 'This playlist is empty. Press <b>+ List</b> under a video to add it here.' : S.tab === 'q' ? 'Up next is empty. Paste links above and press <b>+ Up next</b>.' : S.tab === 'saved' ? 'Nothing saved yet. Press ☆ on a video to keep it for later.' : 'Videos you watch show up here, with where you stopped.') + '</p>'; $('wt-share').hidden = $('wt-clear').hidden = true; return; }
		$('wt-share').hidden = S.tab === 'hist'; $('wt-clear').hidden = false;
		var movable = S.tab === 'q' || !!ol;
		// + button (2026-12-01): shows ✓ when the video is already in Up next, and flashes after a press, so a tap never looks like nothing happened
		var qBtn = function (it) {
			var qi = W.indexOf(S.q, it.key), inQ = qi >= 0 && S.tab !== 'q', fl = qFlash && qFlash.key === it.key && Date.now() - qFlash.t < 1800;
			var t = inQ ? 'In Up next (#' + (qi + 1) + ' of ' + S.q.length + ')' : 'Add to Up next';
			return '<button type="button" class="wt-b wt-qb' + (inQ ? ' wt-inq' : '') + (fl ? ' wt-qflash' : '') + '" data-act="queue" title="' + t + '" aria-label="' + t + '">' + (inQ ? '✓\uFE0E' : '+') + '</button>';
		};
		var order = L.map(function (x, i) { return i; }), rev = S.tab === 'q' && !!S.qRev; if (rev) order.reverse();
		shownKeys = order.map(function (i) { return L[i].key; });
		box.innerHTML = head + order.map(function (i) {
			var it = L[i]; needMeta(it); var picked = selMode && !!sel[it.key];
			var upA = rev ? 'down' : 'up', dnA = rev ? 'up' : 'down', upOff = rev ? i >= L.length - 1 : !i, dnOff = rev ? !i : i >= L.length - 1;
			var h = S.tab === 'hist' ? it : histRec(it), p = W.pct(h), isCur = cur && cur.key === it.key, stared = W.indexOf(S.saved, it.key) >= 0;
			var sub = [W.siteName(it)]; if (it.pv) sub.push('🔒\uFE0E private: opens on YouTube'); else if (it.ul) sub.push('unlisted');
			if (h && h.dur) sub.push(W.done(h) ? 'watched' : W.fmt(h.pos) + ' of ' + W.fmt(h.dur));
			if (S.tab === 'hist') sub.push(W.ago(it.at, now));
			return '<div class="wt-row' + (isCur ? ' wt-cur' : '') + (picked ? ' wt-picked' : '') + '" data-i="' + i + '">' +
				(selMode ? '<label class="wt-selc" title="Pick (Shift-click picks a range)"><input type="checkbox" data-pick' + (picked ? ' checked' : '') + ' aria-label="Pick ' + esc(W.label(it)) + '"></label>' : '') +
				'<button type="button" class="wt-rmain" data-act="play" aria-label="' + (selMode ? 'Pick ' : 'Play ') + esc(W.label(it)) + '">' +
				'<span class="wt-th">' + (it.th ? '<img alt="" loading="lazy" src="' + esc(it.th) + '">' : '<span class="wt-thx">' + esc(W.siteName(it)) + '</span>') + (p ? '<span class="wt-prog"><i style="width:' + p.toFixed(1) + '%"></i></span>' : '') + (isCur ? '<span class="wt-now">▶&#xFE0E; Playing</span>' : '') + '</span>' +
				'<span class="wt-rtx"><b>' + esc(W.label(it)) + '</b><small>' + esc(sub.join(' · ')) + '</small></span></button>' +
				'<span class="wt-racts">' +
				(movable ? (ol ? qBtn(it) : '') + '<button type="button" class="wt-b" data-act="' + upA + '" title="Move up" aria-label="Move up"' + (upOff ? ' disabled' : '') + '>↑</button><button type="button" class="wt-b" data-act="' + dnA + '" title="Move down" aria-label="Move down"' + (dnOff ? ' disabled' : '') + '>↓</button>' : qBtn(it)) +
				(S.tab !== 'saved' ? '<button type="button" class="wt-b" data-act="star" title="' + (stared ? 'Remove from Saved' : 'Save for later') + '" aria-pressed="' + stared + '">' + (stared ? '★' : '☆') + '</button>' : '') +
				(it.u && !W.isLocal(it) ? '<button type="button" class="wt-b" data-act="link" title="Copy the link to this video" aria-label="Copy link">🔗&#xFE0E;</button>' : '') +
				'<button type="button" class="wt-b" data-act="del" title="Remove from this list" aria-label="Remove">✕</button></span></div>';
		}).join('');
	}
	var qFlash = null;
	function loadList(l, replace) {
		if (!l.items.length) { toast('That playlist is empty'); return; }
		if (replace) { S.q = l.items.slice(); S.i = -1; play(S.q[0]); setTab('q'); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
		else { queueAdd(l.items); save(); showMeta(); toast(addedSay(l.items)); renderList(); }
	}
	$('wt-list').addEventListener('click', function (e) {
		if (e.target.closest('[data-lback]')) { openList = null; renderList(); return; }
		if (e.target.closest('[data-lplayall]')) { var ol0 = inList(); if (ol0) loadList(ol0, true); return; }
		var row0 = e.target.closest('.wt-row');
		if (selMode && row0 && (e.target.closest('.wt-selc') || e.target.closest('[data-act=play]'))) { e.preventDefault(); var it0 = listOf(S.tab)[+row0.dataset.i]; if (it0) pick(it0.key, e.shiftKey); return; }
		var b = e.target.closest('[data-act]'), row = e.target.closest('.wt-row'); if (!b || !row) return;
		var L = listOf(S.tab), i = +row.dataset.i, it = L[i], a = b.dataset.act; if (!it) return;
		if (a === 'link') { copy(it.u); return; }
		if (/^l(open|play|queue|ren|share|del)$/.test(a)) {
			if (a === 'lopen') { openList = it.id; renderList(); return; }
			if (a === 'lplay') { loadList(it, true); return; }
			if (a === 'lqueue') { loadList(it, false); return; }
			if (a === 'lren') { var nm = prompt('Name of this playlist:', it.name); if (nm && nm.trim()) it.name = nm.trim().slice(0, 80); }
			if (a === 'lshare') { if (it.items.length) copy(W.shareUrl('https://mes.fm/watch', it.items.slice(0, 50), 0, it.name)); return; }
			if (a === 'ldel') { var bk0 = snap(); S.lists = S.lists.filter(function (x) { return x.id !== it.id; }); save(); renderList(); undoTo(bk0, 'Deleted the playlist "' + it.name + '"'); return; }
			save(); renderList(); return;
		}
		var ol = inList();
		if (a === 'play') { if (S.tab !== 'q' && W.indexOf(S.q, it.key) < 0) { var c = {}; for (var k in it) if (!/^(pos|dur|at)$/.test(k)) c[k] = it[k]; it = c; } else if (S.tab !== 'q') it = S.q[W.indexOf(S.q, it.key)]; play(it); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
		if (ol && (a === 'up' || a === 'down' || a === 'del')) {
			if (a === 'del') { var bk1 = snap(); ol.items = W.remove(ol.items, it.key); save(); renderList(); undoTo(bk1, 'Removed from "' + ol.name + '"'); return; } ol.items = W.move(ol.items, i, i + (a === 'up' ? -1 : 1));
			save(); renderList(); return;
		}
		if (a === 'up' || a === 'down') { var curKey = cur && cur.key; S.q = W.move(S.q, i, i + (a === 'up' ? -1 : 1)); S.i = curKey ? W.indexOf(S.q, curKey) : -1; }
		else if (a === 'queue') {
			var had = W.indexOf(S.q, it.key);
			if (had < 0) queueAdd([it]);
			var at = W.indexOf(S.q, it.key);
			toast(had >= 0 ? 'Already in Up next (#' + (had + 1) + ' of ' + S.q.length + ')' : at < 0 ? 'Up next is full' : 'Added to Up next (#' + (at + 1) + ' of ' + S.q.length + ')');
			qFlash = { key: it.key, t: Date.now() }; setTimeout(function () { if (qFlash && Date.now() - qFlash.t >= 1800) { qFlash = null; renderList(); } }, 1900);
		}
		else if (a === 'star') { if (W.indexOf(S.saved, it.key) >= 0) S.saved = W.remove(S.saved, it.key); else S.saved = W.add(S.saved, [it], true); }
		else if (a === 'del') {
			var bk2 = snap(), lname = { q: 'Up next', saved: 'Saved', hist: 'History' }[S.tab];
			setTimeout(function () { undoTo(bk2, 'Removed from ' + lname); }, 0);
			if (S.tab === 'q') { var ck = cur && cur.key; S.q = W.remove(S.q, it.key); S.i = ck ? W.indexOf(S.q, ck) : -1; }
			else if (S.tab === 'saved') S.saved = W.remove(S.saved, it.key); else S.hist = W.remove(S.hist, it.key);
		}
		save(); renderList(); showMeta();
	});
	$('wt-clear').onclick = function () {
		var names = { q: 'Up next', saved: 'Saved', hist: 'History' }, ol = inList();
		var bk3 = snap();
		if (ol) { ol.items = []; save(); renderList(); undoTo(bk3, 'Emptied "' + ol.name + '"'); return; }
		setTimeout(function () { undoTo(bk3, names[S.tab] + ' cleared'); }, 0);
		if (S.tab === 'q') { S.q = cur ? [cur] : []; S.i = cur ? 0 : -1; } else if (S.tab === 'saved') S.saved = []; else S.hist = [];
		save(); renderList(); showMeta();
	};
	$('wt-share').onclick = function () { var L = listOf(S.tab), ol = inList(); if (L.length) copy(W.shareUrl('https://mes.fm/watch', L.slice(0, 50), 0, ol ? ol.name : '')); };
	$('wt-lnew').onclick = function () {
		var nm = prompt('Name of the new playlist:', (cur && S.tab === 'q' && cur.t ? cur.t.slice(0, 40) + ' and more' : 'My playlist ' + (S.lists.length + 1))); if (!nm || !nm.trim()) return;
		var from = S.tab === 'saved' ? S.saved : S.q, l = W.newList(nm.trim(), from.map(strip)); S.lists.unshift(l); save();
		if (S.tab === 'lists') { openList = l.id; renderList(); } else renderList();
		toast(l.items.length ? 'Saved as the playlist "' + l.name + '" (My playlists). Up next can now be cleared or changed.' : 'Empty playlist made: press + List under a video to fill it');
	};
	/* ---------- picking several videos (2026-12-09): tick boxes, Shift-click = a range, then one action for all ---------- */
	function pick(key, range) {
		var on = !sel[key];
		(range && selAnchor ? W.rangeKeys(shownKeys, selAnchor, key) : [key]).forEach(function (k) { if (on) sel[k] = 1; else delete sel[k]; });
		selAnchor = key; renderList();
	}
	function picked() { var L = listOf(S.tab); return shownKeys.filter(function (k) { return sel[k]; }).map(function (k) { return L[W.indexOf(L, k)]; }).filter(Boolean); }
	function paintBulk(L) {
		var bar = $('wt-bulk'), on = selMode && !(S.tab === 'lists' && !inList()); bar.hidden = !on; if (!on) return;
		var n = (L || []).filter(function (x) { return sel[x.key]; }).length;
		$('wt-bn').textContent = n + ' of ' + L.length + ' picked';
		[].forEach.call(bar.querySelectorAll('[data-bulk]'), function (b) { var k = b.dataset.bulk; b.disabled = !n && !/^(all|none|done)$/.test(k); if (k === 'end') b.hidden = S.tab === 'q'; if (k === 'save') b.hidden = S.tab === 'saved'; if (k === 'none') b.disabled = !n; if (k === 'all') b.disabled = n === L.length; });
		var s = $('wt-blist'), ol = inList(); s.disabled = !n;
		s.innerHTML = '<option value="">+ Add to a playlist…</option>' + S.lists.filter(function (l) { return !ol || l.id !== ol.id; }).map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.name) + ' (' + l.items.length + ')</option>'; }).join('') + '<option value="new">+ New playlist…</option>';
	}
	$('wt-selbtn').onclick = function () { selMode = !selMode; if (!selMode) { sel = {}; selAnchor = null; } renderList(); if (selMode) toast('Tap videos to pick them · Shift-click picks a range'); };
	document.addEventListener('keydown', function (e) { if (selMode && e.key === 'Escape' && !e.target.closest('input, textarea, select')) { selMode = false; sel = {}; renderList(); } });
	$('wt-qopts').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		if (b.dataset.qat) { S.qAt = b.dataset.qat; toast(S.qAt === 'next' ? 'New videos now go right after the one playing' : 'New videos now go at the end of Up next'); }
		if (b.dataset.qrev) S.qRev = b.dataset.qrev === '1';
		save(); renderList();
	});
	$('wt-bulk').addEventListener('click', function (e) {
		var b = e.target.closest('[data-bulk]'); if (!b || b.disabled) return; var k = b.dataset.bulk, items = picked(), ol = inList();
		if (k === 'all') { shownKeys.forEach(function (x) { sel[x] = 1; }); renderList(); return; }
		if (k === 'none') { sel = {}; selAnchor = null; renderList(); return; }
		if (k === 'done') { selMode = false; sel = {}; selAnchor = null; renderList(); return; }
		if (!items.length) return;
		if (k === 'copy') { var u = items.filter(function (x) { return x.u && !W.isLocal(x); }).map(function (x) { return x.u; }); if (!u.length) { toast('Files from this computer have no link'); return; } copy(u.join('\n'), u.length === 1 ? 'Link copied' : u.length + ' links copied (one per line)'); return; }
		if (k === 'share') { if (!items.some(function (x) { return x.u && !W.isLocal(x); })) { toast('Files from this computer have no link'); return; } copy(W.shareUrl('https://mes.fm/watch', items.slice(0, 50), 0, ''), items.length > 50 ? 'Link copied (the first 50)' : 'Link copied: it opens all ' + items.length); return; }
		if (k === 'play') { queueAdd(items, 'next'); var f = S.q[W.indexOf(S.q, items[0].key)]; save(); if (f) play(f); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); toast(items.length === 1 ? 'Playing' : 'Playing the first; the other ' + (items.length - 1) + ' come next'); return; }
		if (k === 'next' || k === 'end') { queueAdd(items, k); save(); renderList(); showMeta(); toast(addedSay(items, k)); return; }
		if (k === 'save') { S.saved = W.add(S.saved, items.map(strip), true); save(); renderList(); toast(items.length === 1 ? 'Saved for later' : items.length + ' saved for later'); return; }
		if (k === 'del') {
			var bk = snap(), keys = {}; items.forEach(function (x) { keys[x.key] = 1; }); var keep = function (x) { return !keys[x.key]; };
			if (ol) ol.items = ol.items.filter(keep);
			else if (S.tab === 'q') { var ck = cur && cur.key; S.q = S.q.filter(keep); S.i = ck ? W.indexOf(S.q, ck) : -1; }
			else if (S.tab === 'saved') S.saved = S.saved.filter(keep); else S.hist = S.hist.filter(keep);
			sel = {}; selAnchor = null; save(); renderList(); showMeta();
			undoTo(bk, items.length + ' removed from ' + (ol ? '"' + ol.name + '"' : { q: 'Up next', saved: 'Saved', hist: 'History' }[S.tab]));
		}
	});
	$('wt-blist').onchange = function () {
		var id = this.value, items = picked(), l; this.value = ''; if (!id || !items.length) return;
		if (id === 'new') { var nm = prompt('Name of the new playlist:', 'My playlist ' + (S.lists.length + 1)); if (!nm || !nm.trim()) { renderList(); return; } l = W.newList(nm.trim(), []); S.lists.unshift(l); }
		else l = W.findList(S.lists, id);
		if (!l) return; var before = l.items.length; l.items = W.add(l.items, items.map(strip)); save(); renderList();
		toast((l.items.length - before) + ' added to "' + l.name + '"' + (l.items.length - before < items.length ? ' (the rest were already in it)' : ''));
	};
	$('wt-histon').onchange = function () { S.histOn = this.checked; save(); toast(this.checked ? 'History is on' : 'History is off: nothing new is kept'); };
	$('wt-track').checked = !!S.keepTrack;
	$('wt-track').onchange = function () { S.keepTrack = this.checked; W.keepTrack = S.keepTrack; if (!S.keepTrack) cleanAll(); save(); renderList(); showMeta(); toast(S.keepTrack ? 'New links keep their tracking codes' : 'Tracking codes are removed from links'); };
	$('wt-leftck').checked = !S.leftOff;
	$('wt-leftck').onchange = function () { S.leftOff = !this.checked; save(); leftTick(); };
	$('wt-ytcov').checked = !!S.ytCov;
	$('wt-ytcov').onchange = function () { S.ytCov = this.checked; delete S.ytCover; save(); ytNote(); };
	$('wt-priv').checked = S.priv !== false;
	$('wt-priv').onchange = function () { S.priv = this.checked; save(); toast(this.checked ? 'Private: players load without your sign-in (from the next video)' : 'Players can now see your sign-in, so views count in your history'); if (cur && !/^(hls|odysee|file|local|bitchute|xvid)$/.test(W.mode(cur))) { var p = position(); play(cur, p ? { t: Math.floor(p.pos) } : {}); } };
	/* Up next: new videos go right after the one playing ("Next", like pasting a link and pressing Watch) or at the end; S.qAt picks the default */
	function queueAdd(items, how) {
		how = how || S.qAt || 'end'; var ck = cur && cur.key, c = items.map(strip);
		S.q = how === 'next' ? W.addNext(S.q, c, ck) : W.add(S.q, c);
		S.i = ck ? W.indexOf(S.q, ck) : -1;
	}
	function addedSay(items, how) { how = how || S.qAt || 'end'; return how === 'next' ? (items.length === 1 ? 'Plays next' : items.length + ' play next, in this order') : items.length + ' added to Up next'; }
	function strip(it) { var c = {}; for (var k in it) if (!/^(pos|dur|at)$/.test(k)) c[k] = it[k]; return c; }

	/* "+ List": add the playing video to one of my playlists */
	function closeMenu() { $('wt-lmenu').hidden = true; document.removeEventListener('pointerdown', menuOut, true); }
	function menuOut(e) { if (!e.target.closest('#wt-lmenu') && !e.target.closest('#wt-addl')) closeMenu(); }
	$('wt-addl').onclick = function () {
		var m = $('wt-lmenu'); if (!m.hidden) { closeMenu(); return; } if (!cur) return;
		m.innerHTML = '<b>Add to a playlist</b>' + S.lists.map(function (l) { var has = W.indexOf(l.items, cur.key) >= 0; return '<button type="button" role="menuitem" data-l="' + esc(l.id) + '"' + (has ? ' aria-checked="true"' : '') + '>' + (has ? '✓ ' : '') + esc(l.name) + ' <small>' + l.items.length + '</small></button>'; }).join('') +
			'<button type="button" role="menuitem" data-l="new">+ New playlist…</button>';
		openMenu(this);
	};
	function openMenu(btn) {
		var m = $('wt-lmenu'), r = btn.getBoundingClientRect(), fs = document.fullscreenElement;
		(fs && fs.contains(btn) ? fs : document.body).appendChild(m);
		m.hidden = false; m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.left)) + 'px';
		m.style.top = (r.bottom + m.offsetHeight + 8 < window.innerHeight ? r.bottom + 4 : Math.max(8, r.top - m.offsetHeight - 4)) + 'px';
		setTimeout(function () { document.addEventListener('pointerdown', menuOut, true); }, 0);
	}
	$('wt-lmenu').addEventListener('click', function (e) {
		var b = e.target.closest('[data-l]'); if (!b || !cur) return; var id = b.dataset.l, l;
		if (id === 'new') { var nm = prompt('Name of the new playlist:', 'My playlist ' + (S.lists.length + 1)); if (!nm || !nm.trim()) return; l = W.newList(nm.trim(), []); S.lists.unshift(l); }
		else l = W.findList(S.lists, id);
		if (!l) return;
		if (W.indexOf(l.items, cur.key) >= 0) { l.items = W.remove(l.items, cur.key); toast('Removed from "' + l.name + '"'); }
		else { l.items = W.add(l.items, [strip(cur)]); toast('Added to "' + l.name + '"'); }
		save(); closeMenu(); renderList();
	});

	/* ---------- quality ----------
	   Our own players with more than one version of the video (3Speak's stream through hls.js, X's files): a real choice, kept in S.vq (lines, 0 = auto).
	   YouTube: its API has not let a page read or set the quality since 2018 (setPlaybackQuality does nothing), so our button opens the way to YouTube's
	   own settings button instead: ytOwn() */
	var qSrc = null;   // {list: W.qList, set(q or null), now() = {h, auto}}
	function qHls(h) {
		var list = W.qList(h.levels.map(function (l, i) { return { w: l.width, h: l.height, br: l.bitrate, i: i }; }));
		qSrc = list.length < 2 ? null : { list: list, set: function (q) { if (q) h.nextLevel = q.i; else h.loadLevel = -1; },
			now: function () { var l = h.levels[h.currentLevel]; return { p: l ? W.qLines(l.width, l.height) : 0, auto: h.autoLevelEnabled }; } };
		var q = qSrc && W.qPick(list, S.vq); if (q) h.loadLevel = q.i;
		paintQ();
	}
	function qFiles(v, info, g) {
		if (!info.qs || info.qs.length < 2) return;
		function lines(u) { var q = info.qs.filter(function (x) { return x.url === u; })[0]; return q ? q.p : 0; }
		qSrc = { list: info.qs, now: function () { return { p: lines(info.url), auto: !S.vq }; }, set: function (q) {
			var u = q ? q.url : info.auto; if (u === info.url || g !== gen) return; var t = v.currentTime, on = !v.paused; info.url = u; v.src = u;
			v.addEventListener('loadedmetadata', function () { if (g !== gen) return; v.currentTime = t; v.playbackRate = S.rate; if (on) v.play().catch(function () {}); paintQ(); }, { once: true });
		} };
		paintQ();
	}
	function qSet(p) { S.vq = p; save(); if (qSrc) { qSrc.set(W.qPick(qSrc.list, p)); toast(p ? 'Quality: ' + p + 'p' : 'Quality: automatic'); } paintQ(); }
	function qChips(cls) {
		var on = W.qPick(qSrc.list, S.vq);
		return '<button type="button" ' + cls + ' data-q="0" aria-pressed="' + !on + '">Auto</button>' + qSrc.list.map(function (q) { return '<button type="button" ' + cls + ' data-q="' + q.p + '" aria-pressed="' + (on === q) + '">' + q.p + 'p</button>'; }).join('');
	}
	function paintQ() {
		var isYt = !!(cur && yt && W.mode(cur) === 'yt'), b = $('wt-q'), box = $('wt-qopt'), n = qSrc && qSrc.now();
		b.hidden = box.hidden = !isYt && !qSrc; b.setAttribute('aria-pressed', String(!!ytOwnOn));
		var t = ytOwnOn ? '✓ Done' : '⚙\uFE0E ' + (n && n.p ? (n.auto ? 'Auto ' : '') + n.p + 'p' : 'Quality'); if (b.textContent !== t) b.textContent = t;
		[].forEach.call(document.querySelectorAll('#wt-stage .wt-spdq, #wt-stage .wt-cq'), function (x) { x.hidden = b.hidden; });
		if (box.hidden) return;
		$('wt-qpick').innerHTML = isYt ? '<button type="button" class="wt-chip" data-q="yt">' + (ytOwnOn ? '✓ Done' : 'Open YouTube\'s settings') + '</button>' : qChips('class="wt-chip"');
		$('wt-qnote').textContent = isYt ? 'YouTube only lets you change the quality with the ⚙ inside its own player. This button stops the video, takes the zoom and our buttons off the picture and leaves YouTube\'s: tap the picture, then ⚙ at the top right, then Quality. ✓ Done brings everything back.'
			: 'Auto follows your connection. A choice is kept for the next videos too.';
	}
	function qPress(btn) {
		if (yt && cur && W.mode(cur) === 'yt') { ytOwn(!ytOwnOn); return; }
		if (!qSrc) return; var m = $('wt-lmenu'); if (!m.hidden) { closeMenu(); return; }
		m.innerHTML = '<b>Quality</b>' + qChips('role="menuitem"');
		[].forEach.call(m.querySelectorAll('[data-q]'), function (b) { if (b.getAttribute('aria-pressed') === 'true') { b.setAttribute('aria-checked', 'true'); b.textContent = '✓ ' + b.textContent; } b.removeAttribute('aria-pressed'); b.onclick = function () { closeMenu(); qSet(+b.dataset.q); }; });
		openMenu(btn);
	}
	$('wt-q').onclick = function () { qPress(this); };
	$('wt-qpick').addEventListener('click', function (e) { var b = e.target.closest('[data-q]'); if (!b) return; if (b.dataset.q === 'yt') { ytOwn(!ytOwnOn); if (ytOwnOn) $('wt-stage').scrollIntoView({ block: 'nearest' }); } else qSet(+b.dataset.q); });
	/* YouTube's own buttons, all of them: the zoom is off (a zoomed picture pushes them out of sight), nothing of ours lies on the picture, and the video
	   is paused, because YouTube then keeps its buttons showing (after one tap on the picture: a page can't make them show). Ends with ✓ Done, another video, or 12 s of playing without a press inside the player */
	var ytOwnOn = false, ownT = 0, ownAt = 0, ownPaused = false;
	function ytState() { try { return yt ? yt.getPlayerState() : -1; } catch (e) { return -1; } }
	function ytOwn(on) {
		if (on === ytOwnOn || (on && !yt)) return;
		if (on) {
			if (zMode) setZMode(false);
			ytOwnOn = true; ownAt = Date.now(); ownPaused = rolling(); if (ownPaused) try { yt.pauseVideo(); } catch (e) {}
			clearInterval(ownT); ownT = setInterval(function () { if (ytState() !== 1) ownAt = Math.max(ownAt, Date.now() - 6000); else if (Date.now() - ownAt > 12000) ytOwn(false); }, 1000);
			toast('Tap the picture: YouTube\'s buttons show. Then ⚙ at the top right, Quality. ✓ Done when finished', null, 5000);
		} else { var go = ownPaused && ytState() === 2; ytOwnOff(); if (go) try { yt.playVideo(); } catch (e) {} }
		$('wt-stage').classList.toggle('wt-ytown', ytOwnOn); applyZoom(); paintQ(); wake();
	}
	function ytOwnOff() { ytOwnOn = false; clearInterval(ownT); var st = $('wt-stage'); if (st) st.classList.remove('wt-ytown'); }

	/* ---------- zoom: scale / move the picture inside its box (pinch, drag, wheel, + / −) ---------- */
	var zMode = false, zPtr = {}, zStart = null, holdOn = null;
	/* press and hold the picture = 2x while held (like the YouTube app); our layer gets the touch, so YouTube's own bar stays hidden */
	function holdStart() {
		if (holdOn || !cur || !W.canSpeed(cur) || !playing()) return false;
		holdOn = { prev: S.rate };
		try { if (yt && ytFast()) ytPost({ mesvs: 'rate', r: Math.max(2, S.rate) }); if (yt && yt.setPlaybackRate) yt.setPlaybackRate(2); else if (vid) vid.playbackRate = Math.max(2, S.rate); } catch (e) {}
		var st = $('wt-stage'), b = st.querySelector('.wt-hold');
		if (!b) { b = document.createElement('div'); b.className = 'wt-hold'; b.setAttribute('aria-hidden', 'true'); st.appendChild(b); }
		b.textContent = '2× ▶▶\uFE0E'; b.hidden = false;
		if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
		return true;
	}
	function holdEnd() {
		if (!holdOn) return; var prev = holdOn.prev;
		try { if (yt && ytFast()) ytPost({ mesvs: 'rate', r: prev }); if (yt && yt.setPlaybackRate) yt.setPlaybackRate(W.ytSpeed(prev)); else if (vid) vid.playbackRate = prev; } catch (e) {}
		setTimeout(function () { holdOn = null; }, 50);
		var b = document.querySelector('#wt-stage .wt-hold'); if (b) b.hidden = true;
	}
	function stageBox() { var st = $('wt-stage'); return { w: st.clientWidth, h: st.clientHeight }; }
	function zoomLayer() {
		var st = $('wt-stage'); if (!st || st.querySelector('.wt-zov')) { applyZoom(); return; }
		var ov = document.createElement('div'); ov.className = 'wt-zov'; ov.hidden = !zMode;
		ov.innerHTML = '<div class="wt-zpill" role="toolbar" aria-label="Zoom">' +
			'<button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" class="wt-zv" title="Back to 100%">100%</button><button type="button" data-z="in" aria-label="Zoom in">+</button>' +
			'<button type="button" data-z="fill" title="Fill the box (crops the black bars)">Fill</button><button type="button" data-z="done" class="wt-zdone">✓ Done</button></div>' +
			'<p class="wt-zhint">Pinch or drag to zoom and move · double-tap = Fill / 100%</p>';
		st.appendChild(ov); wireZoom(ov);
		// mouse computers: no layer over the player at 100% (so YouTube's own clicks, double-click full screen and caption dragging
		// work as on youtube.com); a small zoom strip shows on the right while the pointer is over the video instead
		var mini = document.createElement('div'); mini.className = 'wt-zmini'; mini.setAttribute('role', 'toolbar'); mini.setAttribute('aria-label', 'Zoom');
		mini.innerHTML = '<button type="button" data-z="in" title="Zoom in (+)" aria-label="Zoom in">+</button><button type="button" data-z="reset" class="wt-zv" title="Back to 100% (0)">100%</button><button type="button" data-z="out" title="Zoom out (−)" aria-label="Zoom out">−</button><button type="button" data-z="fill" title="Fill the box (crops the black bars)">Fill</button>' +
			'<button type="button" data-z="flip" class="wt-zmf" title="Switch sides" aria-label="Move the zoom buttons to the other side">⇄</button>' +
			'<button type="button" data-z="x" class="wt-zmf" title="Hide these buttons (click near this edge of the video to bring them back)" aria-label="Hide the zoom buttons">✕</button>';
		mini.addEventListener('click', function (e) { var b = e.target.closest('[data-z]'); if (!b) return; var z = b.dataset.z;
			if (z === 'flip') { S.zmL = !S.zmL; save(); paintZm(); return; } if (z === 'x') { zmGone = true; paintZm(); return; }
			var k = (S.zoom || {}).k || 1; if (z === 'in') zoomTo(k * 1.25); else if (z === 'out') zoomTo(k / 1.25); else if (z === 'reset') zoomTo(1); else zoomTo(fillK()); });
		mini.addEventListener('wheel', function (e) { e.preventDefault(); zoomTo(((S.zoom || {}).k || 1) * Math.pow(1.0015, -e.deltaY)); }, { passive: false });
		st.appendChild(mini); ctlBar(st); spdTab(st); leftPill(st); paintZm(); applyZoom();
	}
	var zmGone = false;
	/* YouTube's own notice panels (e.g. "Federal Emergency Management Agency · ...") sit inside YouTube's frame, where a page
	   cannot reach. Options -> "Cover YouTube's information panel" puts a dark patch over that corner (S.ytCov, off by default);
	   its ✕ turns it off again. Nothing is offered on the picture otherwise. */
	function ytNote() {
		var st = $('wt-stage'); if (!st) return;
		var old = st.querySelector('.wt-ytcover'); if (old) old.remove();
		if (!yt || !S.ytCov) return;
		var c = document.createElement('div'); c.className = 'wt-ytcover';
		c.innerHTML = '<button type="button" class="wt-ytcx" title="Remove the cover (turn it back on in Options)" aria-label="Remove the cover">✕</button>';
		['pointerdown', 'dblclick', 'touchstart'].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		c.querySelector('button').addEventListener('click', function (e) { e.stopPropagation(); S.ytCov = false; save(); c.remove(); var ck = $('wt-ytcov'); if (ck) ck.checked = false; toast('Cover off. Turn it back on in Options.'); });
		st.appendChild(c);
	}
	/* time left at the current speed, top right of the picture (click: time left <-> clock time it ends) */
	var leftT = 0;
	function curRate() {
		if (yt && ytFast()) return ytRate(S.rate);
		try { if (yt && yt.getPlaybackRate) return yt.getPlaybackRate() || 1; } catch (e) {}
		if (vm) return vm.rate || 1;
		return vid && vid.playbackRate ? vid.playbackRate : 1;
	}
	function leftTick() {
		var el = document.querySelector('#wt-stage .wt-left'); if (!el) { clearInterval(leftT); leftT = 0; return; }
		var p = position(), r = curRate();
		if (S.leftOff || !p || !p.dur || p.dur - p.pos < 0.5) { el.hidden = true; return; }
		var sec = (p.dur - p.pos) / r, txt, sp = Math.abs(r - 1) > 0.001 ? '(' + r.toFixed(2) + '×)' : '';
		// S.leftClock: 0 = time left, 1 (or true) = end time 12-hour, 2 = end time 24-hour
		if (S.leftClock) {
			var end = new Date(Date.now() + sec * 1000);
			txt = '@ ' + (S.leftClock === 2
				? end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
				: end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }));
			if (sp) { txt += ' (' + (+r.toFixed(2)) + '×)'; sp = ''; }
		} else txt = '\u2212' + W.fmt(Math.ceil(sec));
		var key = txt + '|' + sp;
		if (el._k !== key) { el._k = key; el.innerHTML = ''; var a = document.createElement('span'); a.textContent = txt; el.appendChild(a);
			if (sp) { var b = document.createElement('span'); b.className = 'wt-leftr'; b.textContent = sp; el.appendChild(b); } }
		el.hidden = false; placeLeft(el);
	}
	/* The pill sits on YouTube's own buttons (settings, CC) on a phone, so it can be moved: drag it anywhere, the place is kept
	   (S.leftPos = {x, y} in % of the free room; none = its corner). The outline + "drag to move" shows for 3 s after a tap.
	   On a touch screen its first place is just below YouTube's top row of buttons. */
	function placeLeft(el) {
		if (!el.parentNode) return;
		var p = W.pillPlace(S.leftPos), under = !p && (ytTouch() || window.matchMedia('(pointer: coarse)').matches);
		el.classList.toggle('is-placed', !!p); el.classList.toggle('is-under', under);
		el.style.left = p ? 'calc((100% - ' + el.offsetWidth + 'px) * ' + (p.x / 100) + ')' : '';
		el.style.top = p ? 'calc((100% - ' + el.offsetHeight + 'px) * ' + (p.y / 100) + ')' : '';
	}
	function leftPill(st) {
		var el = document.createElement('button'), d = null, gripT = 0, moved = false; el.type = 'button'; el.className = 'wt-left'; el.hidden = true;
		el.title = 'Time left at the current speed. Drag it to move it. Click: the time it ends (12-hour), click again: 24-hour, again: time left. Hide it in Options.';
		function room() { return [st.clientWidth - el.offsetWidth, st.clientHeight - el.offsetHeight]; }
		function here() { var r = el.getBoundingClientRect(), b = st.getBoundingClientRect(); return [r.left - b.left, r.top - b.top]; }
		function grip() { el.classList.add('is-grip'); clearTimeout(gripT); gripT = setTimeout(function () { el.classList.remove('is-grip'); }, 3000); }
		['touchstart', 'dblclick'].forEach(function (ev) { el.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		el.addEventListener('pointerdown', function (e) {
			e.stopPropagation(); if (e.button) return; moved = false;
			var h = here(); d = { x: e.clientX, y: e.clientY, l: h[0], t: h[1], id: e.pointerId };
			try { el.setPointerCapture(e.pointerId); } catch (er) {}
		});
		el.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id) return;
			var dx = e.clientX - d.x, dy = e.clientY - d.y; if (!moved && dx * dx + dy * dy < 36) return;
			moved = true; clearTimeout(gripT); el.classList.add('is-grip'); e.preventDefault();
			var r = room(); S.leftPos = W.pillPct(d.l + dx, d.t + dy, r[0], r[1]); placeLeft(el);
		});
		function up(e) { if (!d || e.pointerId !== d.id) return; d = null; if (moved) { save(); grip(); } }
		el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
		el.addEventListener('click', function (e) { e.stopPropagation(); if (moved) { moved = false; return; } S.leftClock = !S.leftClock ? 1 : (S.leftClock === 2 ? 0 : 2); save(); leftTick(); grip(); });
		el.addEventListener('keydown', function (e) {   // the arrow keys move it too
			var k = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (!k) return;
			e.preventDefault(); e.stopPropagation(); var h = here(), r = room(), p = W.pillPct(h[0], h[1], r[0], r[1]);
			S.leftPos = W.pillPlace({ x: p.x + k[0], y: p.y + k[1] }); save(); placeLeft(el); grip();
		});
		st.appendChild(el); clearInterval(leftT); leftT = setInterval(leftTick, 500); leftTick();
	}
	function paintZm() { var m = document.querySelector('#wt-stage .wt-zmini'); if (m) { m.hidden = zmGone; m.classList.toggle('wt-zmL', !!S.zmL); } }
	/* speed tab on the picture's edge (opposite the panel's › tab) in Fill window / full screen: +, −, 2×, 1×, ✕ hides it */
	var spdGone = false;
	// with the side panel (Fill window) the tab sits opposite the panel; on the normal page it is S.spdL's side
	function spdLeft() { var pl = $('wt-player'); return pl && pl.classList.contains('mes-pside') ? pl.classList.contains('mes-pright') : !!S.spdL; }
	function spdTab(st) {
		var t = document.createElement('div'); t.className = 'wt-spd'; t.setAttribute('role', 'toolbar'); t.setAttribute('aria-label', 'Speed');
		t.innerHTML = '<span class="wt-spdv" aria-live="polite" title="Drag to move these buttons">1.00×</span>' +
			'<button type="button" data-sp="up" title="Faster (D)" aria-label="Faster">+</button>' +
			'<button type="button" data-sp="down" title="Slower (S)" aria-label="Slower">−</button>' +
			'<button type="button" data-sp="2" title="Speed 2×">2×</button>' +
			'<button type="button" data-sp="1" title="Normal speed (R)">1×</button>' +
			'<button type="button" data-sp="q" class="wt-spdq" title="Quality" aria-label="Quality" hidden>⚙\uFE0E</button>' +
			'<button type="button" data-sp="flip" class="wt-spdf" title="Switch sides (in Fill window the panel moves to the other side too)" aria-label="Switch sides">⇄</button>' +
			'<button type="button" data-sp="x" class="wt-spdx" title="Hide these buttons (tap the edge to bring them back)" aria-label="Hide the speed buttons">✕</button>';
		['pointerdown', 'dblclick', 'wheel', 'touchstart'].forEach(function (ev) { t.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		t.addEventListener('click', function (e) {
			var b = e.target.closest('[data-sp]'); if (!b) return; var k = b.dataset.sp;
			if (k === 'x') { spdGone = true; syncSpeed(); return; }
			if (k === 'q') { qPress(b); return; }
			if (k === 'flip') {
				var pl = $('wt-player'), q = pl.__mesSide;
				if (pl.classList.contains('mes-pside') && q && q.flip) q.flip.click(); else { S.spdL = !S.spdL; save(); }
				syncSpeed(); return;
			}
			if (!cur || !W.canSpeed(cur)) return;
			if (k === 'up') step(1); else if (k === 'down') step(-1); else setRate(+k);
		});
		holdRepeat(t, function (e) { var b = e.target.closest && e.target.closest('[data-sp="up"], [data-sp="down"]'); return b && cur && W.canSpeed(cur) ? b : null; }, function (b) { step(b.dataset.sp === 'up' ? 1 : -1); });
		// drag the readout: up / down anywhere, across the middle = the other side (S.spdY = % of the free height, S.spdL = side)
		var v = t.querySelector('.wt-spdv'), d = null;
		v.addEventListener('pointerdown', function (e) { if (e.button) return; d = { x0: e.clientX, y0: e.clientY, dy: e.clientY - t.getBoundingClientRect().top, id: e.pointerId }; try { v.setPointerCapture(e.pointerId); } catch (x) {} });
		v.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id || (!d.on && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6)) return;
			var b = st.getBoundingClientRect(), pl = $('wt-player');
			d.on = true; t.classList.add('is-grip'); e.preventDefault();
			S.spdY = W.pillPct(0, e.clientY - b.top - d.dy, 1, st.clientHeight - t.offsetHeight).y;
			if (!pl.classList.contains('mes-pside')) S.spdL = e.clientX - b.left < b.width / 2;
			t.classList.toggle('wt-spdL', spdLeft()); placeSpd(); leftTick();
		});
		['pointerup', 'pointercancel'].forEach(function (ev) { v.addEventListener(ev, function () { if (d && d.on) save(); d = null; t.classList.remove('is-grip'); }); });
		st.appendChild(t); syncSpeed(); paintQ();
		var dn = document.createElement('button'); dn.type = 'button'; dn.className = 'wt-ytdone'; dn.textContent = '✓ Done'; dn.onclick = function () { ytOwn(false); }; st.appendChild(dn);   // shows only where the buttons above the picture are hidden
	}
	function placeSpd() {
		var st = $('wt-stage'), t = st.querySelector('.wt-spd'); if (!t) return;
		var y = typeof S.spdY === 'number' && isFinite(S.spdY) ? Math.max(0, Math.min(100, S.spdY)) : null;
		t.classList.toggle('is-placed', y !== null); t.style.top = y === null ? '' : 'calc((100% - ' + t.offsetHeight + 'px) * ' + (y / 100) + ')';
		st.classList.toggle('wt-spdR', !t.hidden && !t.classList.contains('wt-spdL'));
	}
	/* our own control bar while zoomed in: the zoom scales the player's own controls with the picture (YouTube's bar moves off
	   the screen), and a page can't separate them, so this one sits at the bottom of the box, unscaled */
	var ctlT = 0;
	/* What lies on the picture goes away while the video plays: our bottom bar, and on a touch screen also the time left, the speed column
	   and the panel's small tab. A rule that is looked at again and again (W.calm), not one timer: on a phone the button pressed last keeps
	   :hover and the focus, and one short stop to load used to bring the bar back for the rest of the video. */
	var wokeAt = Date.now(), wokeIdle = false, wakeT = 0, menuT = 0;
	function mouseNow() { return !!(finePtr && finePtr.matches); }
	function wake(e) {
		var pl = $('wt-player'), was = pl.classList.contains('wt-idle'); wokeAt = Date.now();
		if (e && e.type === 'pointerdown') wokeIdle = was;
		if (!was) return;
		pl.classList.remove('wt-idle'); pl.classList.add('wt-waking');   // the tap that brings the buttons back must not press one of them
		clearTimeout(wakeT); wakeT = setTimeout(function () { pl.classList.remove('wt-waking'); }, 380);
	}
	function calm() {   // only while a tap can bring it all back: with our tap layer over the picture, or our bar
		var pl = $('wt-player'), st = $('wt-stage'), c = st.querySelector('.wt-zbar'), bar = !!c && !c.hidden, mouse = mouseNow(), m = $('wt-lmenu'), ov = st.querySelector('.wt-zov');
		if (m && !m.hidden) menuT = Date.now();
		var idle = W.calm({ on: !!cur && !document.hidden && (bar || (!mouse && !!ov && !ov.hidden)), playing: rolling(), still: Date.now() - Math.max(wokeAt, menuT),
			busy: zMode || (bar && c.__drag()) || !!st.querySelector('.is-grip, .wt-capdrag') || (mouse && bar && c.matches(':hover')) });
		if (idle && !pl.classList.contains('wt-idle')) { var a = document.activeElement; if (a && a.closest && a.closest('.wt-zbar, .wt-spd, .wt-left')) a.blur(); }
		pl.classList.toggle('wt-idle', idle);
	}
	setInterval(calm, 300);
	['pointerdown', 'pointermove', 'pointerup'].forEach(function (ev) { $('wt-player').addEventListener(ev, wake, true); });
	document.addEventListener('keydown', function () { wake(); }, true);
	function ctlBar(st) {
		var c = document.createElement('div'); c.className = 'wt-zbar'; c.hidden = true; c.setAttribute('role', 'toolbar'); c.setAttribute('aria-label', 'Player');
		c.innerHTML = '<button type="button" data-c="play" class="wt-cplay" aria-label="Play or pause (K)">▶&#xFE0E;</button>' +
			'<button type="button" data-c="back" aria-label="Back 10 seconds" title="Back 10 s">−10</button>' +
			'<button type="button" data-c="fwd" aria-label="Forward 10 seconds" title="Forward 10 s">+10</button>' +
			'<span class="wt-ctime">0:00 / 0:00</span>' +
			'<input type="range" class="wt-cseek" min="0" max="1000" step="1" value="0" aria-label="Seek">' +
			'<button type="button" data-c="cc" class="wt-ccb" aria-label="Captions" aria-pressed="false">CC</button>' +
			'<button type="button" data-c="q" class="wt-cq" aria-label="Quality" title="Quality" hidden>⚙\uFE0E</button>' +
			'<button type="button" data-c="mute" class="wt-cmute" aria-label="Mute or unmute">🔊&#xFE0E;</button>';
		['pointerdown', 'dblclick', 'wheel', 'touchstart'].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		c.addEventListener('click', function (e) {
			var b = e.target.closest('[data-c]'); if (!b) return; var k = b.dataset.c;
			if (k === 'cc') toggleCC({ currentTarget: b }); else if (k === 'q') qPress(b); else if (k === 'play') togglePlay(); else if (k === 'back') seekBy(-10); else if (k === 'fwd') seekBy(10);
			else if (k === 'mute') {
				try { if (yt && yt.isMuted) { if (yt.isMuted()) yt.unMute(); else yt.mute(); } else if (vid) vid.muted = !vid.muted; } catch (x) {}
			}
			setTimeout(ctlTick, 60); wake();
		});
		var sk = c.querySelector('.wt-cseek'), dragging = false;
		sk.addEventListener('input', function () {
			dragging = true; var p = position(); if (!p || !p.dur) return; var t = p.dur * sk.value / 1000;
			c.querySelector('.wt-ctime').textContent = W.fmt(t) + ' / ' + W.fmt(p.dur); wake();
		});
		sk.addEventListener('change', function () {
			dragging = false; wake(); var p = position(); if (!p || !p.dur) return; var t = p.dur * sk.value / 1000;
			try { if (yt && yt.seekTo) yt.seekTo(t, true); else if (vm) vm.p.setCurrentTime(t).catch(function () {}); else if (vid) vid.currentTime = t; } catch (x) {}
			setTimeout(ctlTick, 120);
		});
		['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { sk.addEventListener(ev, function () { setTimeout(function () { dragging = false; }, 60); }); });   // a drag back to where it began sends no change
		c.__drag = function () { return dragging; };
		st.appendChild(c); paintCC(); paintQ();
	}
	function playing() {
		try { if (yt && yt.getPlayerState) return yt.getPlayerState() === 1; } catch (e) {}
		if (vm) return !vm.paused;
		return !!(vid && !vid.paused && !vid.ended);
	}
	/* playing, or only loading the next bit */
	function rolling() {
		try { if (yt && yt.getPlayerState) { var q = yt.getPlayerState(); return q === 1 || q === 3; } } catch (e) {}
		return playing();
	}
	function ctlTick() {
		var c = document.querySelector('#wt-stage .wt-zbar'); if (!c || c.hidden) return;
		var p = position() || { pos: 0, dur: 0 }, on = playing();
		c.querySelector('.wt-cplay').innerHTML = on ? '❚❚' : '▶&#xFE0E;';
		if (!c.__drag()) {
			c.querySelector('.wt-ctime').textContent = W.fmt(p.pos) + ' / ' + (p.dur ? W.fmt(p.dur) : '0:00');
			var sk = c.querySelector('.wt-cseek'); sk.value = p.dur ? Math.round(p.pos / p.dur * 1000) : 0;
			sk.style.setProperty('--p', (p.dur ? p.pos / p.dur * 100 : 0) + '%');
		}
		var m = false; try { m = yt && yt.isMuted ? yt.isMuted() : !!(vid && vid.muted); } catch (e) {}
		c.querySelector('.wt-cmute').innerHTML = m ? '🔇&#xFE0E;' : '🔊&#xFE0E;';
	}
	function ctlSync(st, z) {
		var c = st.querySelector('.wt-zbar'); if (!c) return;
		var want = z.k > 1.001 && !zMode && S.zctl !== false && !!cur && /^(yt|hls|odysee|file|local|bitchute|xvid)$/.test(W.mode(cur)) && !!st.querySelector('iframe#wt-yt, video');
		if (c.hidden === !want) { if (want) ctlTick(); return; }
		c.hidden = !want; st.classList.toggle('wt-hasctl', want); clearInterval(ctlT);
		if (vid) vid.controls = !want;   // the video's own bar would show, scaled and moved, under ours
		if (want) { ctlTick(); wake(); ctlT = setInterval(ctlTick, 300); }
	}
	var finePtr = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
	if (finePtr && finePtr.addEventListener) finePtr.addEventListener('change', function () { applyZoom(); });
	function applyZoom() {
		var st = $('wt-stage'), b = stageBox(), z = W.clampZoom(S.zoom || {}, b.w, b.h); S.zoom = z; if (ytOwnOn) z = { k: 1, x: 0, y: 0 };
		st.style.setProperty('--zk', z.k); st.style.setProperty('--zx', z.x + 'px'); st.style.setProperty('--zy', z.y + 'px');
		st.classList.toggle('wt-zoomed', z.k > 1.001);
		var pct = Math.round(z.k * 100) + '%'; st.querySelectorAll('.wt-zv').forEach(function (v) { v.textContent = pct; });
		var zb = $('wt-zoom'); zb.innerHTML = '🔍&#xFE0E; ' + (z.k > 1.001 ? pct : 'Zoom'); zb.setAttribute('aria-pressed', String(zMode));
		// the layer is always over a playing video (pinch / drag / double-tap zoom, tap = play / pause); it leaves the player's
		// own control bar at the bottom free, except in zoom mode. Not over Rumble / BitChute / X: their play button is inside
		// their own player, which a page can't press for you.
		var ov = st.querySelector('.wt-zov'), touch = touchOn(), fill = $('wt-player').classList.contains('mes-pfill');
		if (ov) {
			ov.hidden = !(zMode || touch) || ytOwnOn;
			ov.classList.toggle('wt-zfull', zMode);
			ov.style.touchAction = zMode || fill || z.k > 1.001 ? 'none' : 'pan-y';   // a swipe over the video still scrolls the page
		}
		st.classList.toggle('wt-ztouch', touch && !zMode);
		var ytt = ytTouch() && !zMode && z.k <= 1.001;
		if (st.classList.contains('wt-ytt') !== ytt) { st.classList.toggle('wt-ytt', ytt); placeSpd(); leftTick(); }
		ctlSync(st, z);
	}
	/* YouTube on a touch screen. Its own buttons (sound, CC, settings, full screen) sit along the top right and the right edge of
	   the picture, inside its frame. So there our tap layer has a gap (.wt-ytt in app.css), the speed column and the time left start
	   below YouTube's top row, and both step aside while YouTube's buttons can be used:
	   wt-ytpeek = its controls are showing (paused, or just after a tap on the picture): the speed column hides
	   wt-ythand = the person is pressing something inside YouTube's frame (it takes the focus: the only sign a page gets):
	   everything of ours is out of the way for 9 s after the last press, so its menus can be used too */
	var peekT = 0, handT = 0;
	function ytTouch() { return !!cur && W.mode(cur) === 'yt' && !(finePtr && finePtr.matches); }
	function ytPeek(ms) {
		var st = $('wt-stage'); clearTimeout(peekT); if (!yt) { st.classList.remove('wt-ytpeek'); return; }
		if (ms > 1) st.classList.add('wt-ytpeek');
		peekT = setTimeout(function () { var s = -1; try { s = yt ? yt.getPlayerState() : -1; } catch (e) {} st.classList.toggle('wt-ytpeek', s === 2); }, ms > 1 ? ms : 3200);
	}
	function ytHand(on) {
		clearTimeout(handT); $('wt-stage').classList.toggle('wt-ythand', on);
		if (on) handT = setTimeout(function () { ytHand(false); }, 9000);
	}
	function ytFocus() {
		var f = document.getElementById('wt-yt'); if (!f || document.activeElement !== f || !yt) return;
		ownAt = Date.now(); ytCcSure = false; ytCcTill = 0;   // the person may have pressed YouTube's CC
		if (!ytTouch()) return;
		ytHand(true);
		setTimeout(function () { if (document.activeElement === f) { f.blur(); window.focus(); } }, 350);   // so the next press is noticed too
	}
	window.addEventListener('blur', function () { setTimeout(ytFocus, 0); });
	setInterval(function () { if (yt && !document.hidden) ytFocus(); }, 400);   // iPhone: no blur event for a press inside a frame
	function touchOn() {
		if (S.pz === false || !cur) return false;
		var m = W.mode(cur); if (!/^(yt|hls|odysee|file|local|bitchute|xvid)$/.test(m)) return false;
		if (finePtr && finePtr.matches && ((S.zoom || {}).k || 1) <= 1.001) return false;   // mouse at 100%: leave the player alone
		return !!$('wt-stage').querySelector('iframe#wt-yt, video');
	}
	var zSave = 0; function zoomTo(k, px, py) {
		// keep the point (px, py) (from the box centre) still while the scale changes
		var z = S.zoom || { k: 1, x: 0, y: 0 }; k = Math.max(1, Math.min(4, k)); px = px || 0; py = py || 0;
		S.zoom = { k: k, x: px - (px - z.x) / z.k * k, y: py - (py - z.y) / z.k * k }; applyZoom();
		clearTimeout(zSave); zSave = setTimeout(save, 400);
	}
	function fillK() { var b = stageBox(), ar = vid && vid.videoWidth ? vid.videoWidth / vid.videoHeight : 16 / 9; return W.fillZoom(b.w, b.h, ar); }
	function zprevH() { var pl = $('wt-player'); if (pl.classList.contains('wt-zprev')) pl.style.setProperty('--wt-zh', pl.clientHeight + 'px'); else pl.style.removeProperty('--wt-zh'); }
	window.addEventListener('resize', function () { zprevH(); });
	function setZMode(on) {
		if (on && ytOwnOn) ytOwn(false);
		zMode = on;
		// Fill window / full screen with the side panel showing: while zooming, the picture takes the whole window under a
		// see-through panel, so what you frame is exactly what you get with the panel hidden
		var pl = $('wt-player'), prev = on && pl.classList.contains('mes-pside') && !pl.classList.contains('mes-pmini');
		pl.classList.toggle('wt-zprev', prev); if (prev) pl.scrollTop = 0; zprevH();
		if (pl.__mesSide) requestAnimationFrame(function () { pl.__mesSide.apply(); applyZoom(); });   // panel padding changed: re-size the stage
		if (on) toast(prev ? 'Zooming over the whole window (the panel is see-through) · Done when finished' : 'Pinch or drag on the picture · + / − · Done when finished');
		applyZoom(); requestAnimationFrame(applyZoom);
	}
	function wireZoom(ov) {
		ov.querySelector('.wt-zpill').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
		ov.addEventListener('click', function (e) {
			var b = e.target.closest('[data-z]'); if (!b) return; var z = b.dataset.z, k = (S.zoom || {}).k || 1;
			if (z === 'in') zoomTo(k * 1.25); else if (z === 'out') zoomTo(k / 1.25); else if (z === 'reset') zoomTo(1); else if (z === 'fill') zoomTo(fillK()); else if (z === 'done') setZMode(false);
		});
		function rel(e) { var r = ov.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; }
		var st0 = $('wt-stage'), lastTap = null, tapT = 0, g = null;   // g = this gesture: start time / place, moved, more than one finger
		ov.addEventListener('pointerdown', function (e) {
			try { ov.setPointerCapture(e.pointerId); } catch (x) {} zPtr[e.pointerId] = rel(e);
			var ids = Object.keys(zPtr), z = S.zoom || { k: 1, x: 0, y: 0 };
			if (ids.length === 1) {
				// the layer takes the taps, so a menu the player opened itself (its ⋮ button) would never see a tap outside it and stay
				// open: switching the controls off and on closes it
				if (vid && vid.controls && e.pointerType !== 'mouse') { vid.controls = false; vid.controls = true; }
				g = { idle: wokeIdle && st0.classList.contains('wt-hasctl'), t: Date.now(), x: e.clientX, y: e.clientY, moved: false, multi: false, held: false };
				zStart = { p: zPtr[ids[0]], z: z };
				var gg = g; clearTimeout(g.ht);
				if (!zMode && e.pointerType !== 'mouse') g.ht = setTimeout(function () { if (g === gg && !gg.moved && !gg.multi && Object.keys(zPtr).length === 1 && holdStart()) gg.held = true; }, 450);
			} else if (ids.length === 2) {
				if (g) { g.multi = true; clearTimeout(g.ht); if (g.held) { holdEnd(); g.held = false; } }
				var a = zPtr[ids[0]], c = zPtr[ids[1]];
				zStart = { mid: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, d: Math.hypot(a.x - c.x, a.y - c.y) || 1, z: z };
			}
		});
		ov.addEventListener('pointermove', function (e) {
			if (!zPtr[e.pointerId] || !zStart) return; zPtr[e.pointerId] = rel(e);
			if (g && g.held) return;   // holding for 2x: sliding the finger doesn't move the picture
			if (g && !g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) g.moved = true;
			if (g && !g.moved) return;
			var ids = Object.keys(zPtr), z0 = zStart.z;
			if (ids.length === 1 && zStart.p) { var p = zPtr[ids[0]]; S.zoom = { k: z0.k, x: z0.x + p.x - zStart.p.x, y: z0.y + p.y - zStart.p.y }; }
			else if (ids.length >= 2 && zStart.mid) {
				var a = zPtr[ids[0]], c = zPtr[ids[1]], mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, k = Math.max(1, Math.min(4, z0.k * (Math.hypot(a.x - c.x, a.y - c.y) || 1) / zStart.d));
				S.zoom = { k: k, x: mid.x - (zStart.mid.x - z0.x) / z0.k * k, y: mid.y - (zStart.mid.y - z0.y) / z0.k * k };
			}
			applyZoom();
		});
		function up(e) {
			if (g) clearTimeout(g.ht);
			if (g && g.held) { holdEnd(); delete zPtr[e.pointerId]; if (!Object.keys(zPtr).length) g = null; zStart = null; return; }
			if (e.type === 'pointerup' && g && !g.moved && !g.multi && Date.now() - g.t < 400 && Object.keys(zPtr).length === 1) tap(e);
			delete zPtr[e.pointerId];
			if (!Object.keys(zPtr).length) g = null; var ids = Object.keys(zPtr); zStart = ids.length === 1 ? { p: zPtr[ids[0]], z: S.zoom } : null; clearTimeout(zSave); zSave = setTimeout(save, 400); }
		ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
		ov.addEventListener('contextmenu', function (e) { if (e.pointerType !== 'mouse' || (g && g.held)) e.preventDefault(); });
		// one tap = play / pause (after a moment, in case a second tap follows); two taps = Fill / back to 100%
		function tap(e) {
			var now = Date.now(), p = rel(e);
			if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
				clearTimeout(tapT); lastTap = null;
				var k = (S.zoom || {}).k || 1; if (k > 1.05) zoomTo(1); else zoomTo(fillK(), p.x, p.y);
				return;
			}
			lastTap = { t: now, x: e.clientX, y: e.clientY };
			if (g && (g.idle || g.t - menuT < 450)) { clearTimeout(tapT); return; }   // our bar was hidden, or a menu open: this tap only shows the one / closes the other
			clearTimeout(tapT); tapT = setTimeout(function () { lastTap = null; if (!zMode) { togglePlay(); ytPeek(3200); } }, 300);
		}
		ov.addEventListener('wheel', function (e) {
			// plain wheel scrolls the page, unless the video fills the window or zoom mode is on; Ctrl + wheel / trackpad pinch always zooms
			if (!(zMode || e.ctrlKey || $('wt-player').classList.contains('mes-pfill'))) return;
			e.preventDefault(); var p = rel(e); zoomTo(((S.zoom || {}).k || 1) * Math.pow(1.0015, -e.deltaY), p.x, p.y); }, { passive: false });
	}
	$('wt-zoom').onclick = function () { setZMode(!zMode); };
	if (window.ResizeObserver) new ResizeObserver(function () { applyZoom(); }).observe($('wt-stage'));
	if (window.MutationObserver) new MutationObserver(function () { applyZoom(); }).observe($('wt-stage'), { childList: true });
	$('wt-opts').open = !!S.opts;
	$('wt-opts').addEventListener('toggle', function () { if (S.opts !== $('wt-opts').open) { S.opts = $('wt-opts').open; save(); } });
	$('wt-pz').checked = S.pz !== false;
	$('wt-pz').onchange = function () { S.pz = this.checked; save(); applyZoom(); };
	$('wt-zctl').checked = S.zctl !== false;
	$('wt-zctl').onchange = function () { S.zctl = this.checked; save(); applyZoom(); };

	/* ---------- player bar ---------- */
	$('wt-prev').onclick = function () { go(-1); };
	$('wt-next').onclick = function () { go(1); };
	$('wt-stage').addEventListener('click', function (e) { if (e.target.closest('[data-act=next]')) go(1); });
	$('wt-star').onclick = function () { if (!cur) return; if (W.indexOf(S.saved, cur.key) >= 0) { S.saved = W.remove(S.saved, cur.key); toast('Removed from Saved'); } else { S.saved = W.add(S.saved, [cur], true); toast('Saved for later'); } save(); showMeta(); renderList(); };
	$('wt-copy').onclick = function () { if (!cur) return; var p = position(); copy(W.shareUrl('https://mes.fm/watch', [cur], p && W.mode(cur) !== 'embed' ? p.pos : 0)); };
	$('wt-auto').checked = S.auto !== false;
	$('wt-auto').onchange = function () { S.auto = this.checked; save(); };

	/* ---------- keys ---------- */
	function togglePlay() {
		if (yt && yt.getPlayerState) { try { if (yt.getPlayerState() === 1) yt.pauseVideo(); else yt.playVideo(); } catch (e) {} return true; }
		if (vm) { if (vm.paused) vm.p.play().catch(function () {}); else vm.p.pause().catch(function () {}); return true; }
		if (vid) { if (vid.paused) vid.play().catch(function () {}); else vid.pause(); return true; }
		return false;
	}
	function seekBy(d) {
		var p = position(); if (!p) return;
		var t = Math.max(0, Math.min((p.dur || 1e9) - 0.5, p.pos + d));
		if (yt && yt.seekTo) yt.seekTo(t, true); else if (vm) vm.p.setCurrentTime(t).catch(function () {}); else if (vid) vid.currentTime = t;
		toast((d > 0 ? '+' : '−') + Math.abs(d) + ' s · ' + W.fmt(t));
	}
	document.addEventListener('keydown', function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		var tg = e.target; if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
		if (tg && tg.tagName === 'VIDEO' && /^(\s|ArrowLeft|ArrowRight)$/.test(e.key)) return;   // the video's own controls handle these
		var k = e.key.toLowerCase(), used = true;
		if (k === ' ' || k === 'k') used = togglePlay();
		else if (k === 'j') seekBy(-10); else if (k === 'l') seekBy(10);
		else if (e.key === 'ArrowLeft' && cur) seekBy(-5); else if (e.key === 'ArrowRight' && cur) seekBy(5);
		else if (k === 's' && cur && W.canSpeed(cur)) step(-1); else if (k === 'd' && cur && W.canSpeed(cur)) step(1); else if (k === 'r' && cur && W.canSpeed(cur)) setRate(1);
		else if (k === 'n') go(e.shiftKey ? -1 : 1);
		else if (k === 'z') setZMode(!zMode);
		else if (k === 'c' && e.shiftKey) toggleCC({ currentTarget: $('wt-cc') });
		else if (k === 'c') $('wt-cmbtn').click();
		else if ((e.key === '+' || e.key === '=') && cur) zoomTo(((S.zoom || {}).k || 1) * 1.25);
		else if ((e.key === '-' || e.key === '_') && cur) zoomTo(((S.zoom || {}).k || 1) / 1.25);
		else if (k === '0' && cur) zoomTo(1);
		else if (e.key === 'Escape' && zMode) setZMode(false);
		else if (k === 'w') { var fb = $('wt-pbtns').querySelector('button'); if (fb) fb.click(); }
		else used = false;
		if (used) e.preventDefault();
	});

	/* ---------- start ---------- */
	/* ---------- files from this computer ----------
	   A file plays from a blob: URL in our own <video>; nothing is uploaded. The File lives in LOCAL for this tab; where the browser
	   gives a file handle (Chrome / Edge / Opera: picked with the file picker, dropped, or sent from Gallery) it is kept in IndexedDB
	   "mes-watch", so after a reload one click of "Open it again" brings the same file back. Other browsers: drop it again. */
	var LOCAL = {}, LURL = null, WHOST = window.MESWatchHost || null;   // WHOST: the MES Gallery apps hand over files that are not File objects ({name, size, lastModified, src()})
	function fdb() { return new Promise(function (res, rej) { if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB')); var r = indexedDB.open('mes-watch', 1); r.onupgradeneeded = function () { r.result.createObjectStore('fh'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function fput(key, h) { return fdb().then(function (db) { return new Promise(function (res) { var t = db.transaction('fh', 'readwrite'); t.objectStore('fh').put(h, key); t.oncomplete = res; t.onerror = t.onabort = res; }); }).catch(function () {}); }
	function fget(key) { return fdb().then(function (db) { return new Promise(function (res) { var r = db.transaction('fh').objectStore('fh').get(key); r.onsuccess = function () { res(r.result || null); }; r.onerror = function () { res(null); }; }); }).catch(function () { return null; }); }
	// the File for an item: this tab's copy, else the remembered handle (asks permission when `ask` and we are inside a click)
	function fileOf(it, ask) {
		if (LOCAL[it.key]) return Promise.resolve(LOCAL[it.key]);
		if (WHOST) return Promise.resolve(WHOST.file(it)).then(function (f) { if (f) LOCAL[it.key] = f; return f || null; }, function () { return null; });
		return fget(it.key).then(function (h) {
			if (!h || !h.getFile) return null;
			var perm = h.queryPermission ? h.queryPermission({ mode: 'read' }) : Promise.resolve('granted');
			return perm.then(function (p) {
				if (p === 'granted') return h.getFile();
				if (!ask || !h.requestPermission) return null;
				return h.requestPermission({ mode: 'read' }).then(function (p2) { return p2 === 'granted' ? h.getFile() : null; });
			}).then(function (f) { if (f) LOCAL[it.key] = f; return f || null; }, function () { return null; });
		});
	}
	function localSrc(it) {
		return fileOf(it, true).then(function (f) {
			if (!f) { var e = new Error('missing'); e.missing = true; throw e; }
			if (LURL) { try { URL.revokeObjectURL(LURL); } catch (x) {} }
			if (f.src) { LURL = null; return Promise.resolve(f.src()).then(function (u) { return { url: u }; }); }
			LURL = URL.createObjectURL(f);
			return { url: LURL };
		});
	}
	function localMissing(g) {
		fget(cur.key).then(function (h) {
			if (g !== gen) return;
			var name = esc(W.label(cur));
			if (h && h.requestPermission) {
				setStage('<div class="wt-empty"><b>' + name + '</b><span>This file is on your computer. The browser asks once after the page was closed before MES Watch may open it again.</span><button type="button" class="tu-btn tu-btn--primary" data-lact="again">▶&#xFE0E; Open it again</button><button type="button" class="tu-btn tu-btn--ghost" data-lact="pick">📁&#xFE0E; Pick it myself</button></div>');
			} else {
				setStage('<div class="wt-empty"><b>' + name + '</b><span>This file is on your computer and the browser forgot it when the page was closed. Drop it here or pick it again; it carries on where you stopped.' + (window.showOpenFilePicker ? '' : ' (Chrome, Edge and Opera can remember files: then it is one click.)') + '</span><button type="button" class="tu-btn tu-btn--primary" data-lact="pick">📁&#xFE0E; Pick the file</button></div>');
			}
		});
	}
	$('wt-stage').addEventListener('click', function (e) {
		var b = e.target.closest('[data-lact]'); if (!b || !cur) return;
		if (b.dataset.lact === 'again') { fileOf(cur, true).then(function (f) { if (f) play(cur); else toast('The browser did not allow it. Pick the file instead.'); }); }
		else pickFiles('play');
	});
	// a small picture for the lists, taken from the video a few seconds in
	function grabThumb(v, g) {
		function grab() {
			if (g !== gen || cur.th) { v.removeEventListener('timeupdate', grab); return; }
			if (!v.videoWidth || (v.currentTime < 2 && (v.duration || 0) > 6)) return;
			v.removeEventListener('timeupdate', grab);
			try {
				var w = 192, h = Math.round(w * v.videoHeight / v.videoWidth), c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, Math.min(h, 192));
				c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
				setMeta(cur.key, '', c.toDataURL('image/jpeg', 0.6));
			} catch (x) {}
		}
		v.addEventListener('timeupdate', grab);
	}
	/* entries [{f: File, h: handle|null}] -> items, then play / Up next / Saved like pasted links */
	function addFiles(entries, how, opts) {
		var items = [], skipped = 0;
		entries.forEach(function (e) {
			if (!e || !e.f) return;
			if (!W.isMediaFile(e.f.name, e.f.type)) { skipped++; return; }
			var it = W.localItem(e.f); LOCAL[it.key] = e.f; if (e.h && e.h.kind === 'file') fput(it.key, e.h);
			if (!items.some(function (x) { return x.key === it.key; })) items.push(it);
		});
		if (!items.length) { msg(skipped ? 'Those files are not videos or sound (MES Watch plays video and audio files).' : 'No files came through.'); return; }
		msg(skipped ? skipped + ' file' + (skipped > 1 ? 's' : '') + ' skipped (not video or sound).' : '');
		if (how === 'next') { queueAdd(items); save(); setTab('q'); showMeta(); toast(addedSay(items)); return; }
		if (how === 'save') { S.saved = W.add(S.saved, items, true); save(); setTab('saved'); toast(items.length === 1 ? 'Saved for later' : items.length + ' saved for later'); return; }
		// the same files already in the lists keep their place; the first one plays
		var at = Math.max(0, S.i + 1), fresh = items.filter(function (x) { return W.indexOf(S.q, x.key) < 0; });
		S.q = S.q.slice(); Array.prototype.splice.apply(S.q, [at, 0].concat(fresh));
		play(S.q[W.indexOf(S.q, items[0].key)], opts && opts.t ? { t: opts.t } : {}); setTab('q');
		if (items.length > 1) toast('Playing ' + W.label(items[0]) + ' · ' + (items.length - 1) + ' more in Up next');
	}
	var ACCEPT = 'video/*,audio/*,.mkv,.avi,.mov,.m4v,.flac,.opus';
	function pickFiles(how) {
		if (window.showOpenFilePicker) {
			window.showOpenFilePicker({ multiple: true, id: 'mes-watch', types: [{ description: 'Videos and sound', accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.ogv', '.avi'], 'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus'] } }], excludeAcceptAllOption: false })
				.then(function (hs) { return Promise.all(hs.map(function (h) { return h.getFile().then(function (f) { return { f: f, h: h }; }); })); })
				.then(function (es) { addFiles(es, how); }, function (e) { if (e && e.name !== 'AbortError') pickInput(how); });
			return;
		}
		pickInput(how);
	}
	function pickInput(how) {
		var inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = ACCEPT;
		inp.onchange = function () { addFiles(Array.prototype.map.call(inp.files || [], function (f) { return { f: f, h: null }; }), how); };
		inp.click();
	}
	$('wt-file').onclick = function () { pickFiles('play'); };
	// dropping files (or a folder) anywhere on the page
	var dragN = 0;
	function hasFiles(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files') >= 0; }
	document.addEventListener('dragenter', function (e) { if (!hasFiles(e)) return; dragN++; $('wt').classList.add('wt-dropping'); });
	document.addEventListener('dragleave', function () { if (dragN && --dragN === 0) $('wt').classList.remove('wt-dropping'); });
	document.addEventListener('dragover', function (e) { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
	document.addEventListener('drop', function (e) {
		if (!hasFiles(e)) return;
		e.preventDefault(); dragN = 0; $('wt').classList.remove('wt-dropping');
		var how = e.target.closest && e.target.closest('#wt-tabs, #wt-list') ? 'next' : 'play';
		// every handle / entry must be asked for during the drop event itself
		var its = Array.prototype.slice.call(e.dataTransfer.items || []).filter(function (x) { return x.kind === 'file'; });
		var jobs = its.map(function (x) {
			var hp = x.getAsFileSystemHandle ? x.getAsFileSystemHandle().catch(function () { return null; }) : Promise.resolve(null);
			var en = x.webkitGetAsEntry ? x.webkitGetAsEntry() : null, f = x.getAsFile();
			return hp.then(function (h) {
				if (h && h.kind === 'directory') return fromDirHandle(h);
				if (!h && en && en.isDirectory) return fromDirEntry(en);
				return f ? [{ f: f, h: h }] : [];
			});
		});
		if (!jobs.length) { addFiles(Array.prototype.map.call(e.dataTransfer.files || [], function (f) { return { f: f, h: null }; }), how); return; }
		Promise.all(jobs).then(function (arr) {
			var all = [].concat.apply([], arr), folder = arr.some(function (a, i) { return a.length && a._dir; });
			addFiles(all, how);
			if (folder) setTimeout(function () { toast('A whole folder? Browse it with thumbnails in MES Gallery (mes.fm/gallery).'); }, 2600);
		});
	});
	function natural(a, b) { return a.f.name.localeCompare(b.f.name, undefined, { numeric: true, sensitivity: 'base' }); }
	function fromDirHandle(dir) {
		var out = [];
		function walk(d, depth) {
			return (async function () { for await (var ent of d.values()) { if (out.length >= 500) break; if (ent.kind === 'file' && W.isMediaFile(ent.name)) { try { out.push({ f: await ent.getFile(), h: ent }); } catch (x) {} } else if (ent.kind === 'directory' && depth < 3 && ent.name[0] !== '.') await walk(ent, depth + 1); } })();
		}
		return walk(dir, 0).then(function () { out.sort(natural); out._dir = 1; return out; }, function () { out._dir = 1; return out; });
	}
	function fromDirEntry(dir) {
		var out = [];
		function readAll(rd) { return new Promise(function (res) { var all = []; (function more() { rd.readEntries(function (es) { if (!es.length) return res(all); all = all.concat(es); more(); }, function () { res(all); }); })(); }); }
		function walk(d, depth) {
			return readAll(d.createReader()).then(function (es) {
				return es.reduce(function (p, en) { return p.then(function () {
					if (out.length >= 500) return;
					if (en.isFile && W.isMediaFile(en.name)) return new Promise(function (res) { en.file(function (f) { out.push({ f: f, h: null }); res(); }, function () { res(); }); });
					if (en.isDirectory && depth < 3 && en.name[0] !== '.') return walk(en, depth + 1);
				}); }, Promise.resolve());
			});
		}
		return walk(dir, 0).then(function () { out.sort(natural); out._dir = 1; return out; });
	}
	// pasting files (copied in the file manager) into the link box
	$('wt-in').addEventListener('paste', function (e) {
		var fs = e.clipboardData && e.clipboardData.files; if (!fs || !fs.length) return;
		e.preventDefault(); addFiles(Array.prototype.map.call(fs, function (f) { return { f: f, h: null }; }), 'play');
	});
	// MES Gallery's "Play in Watch": ?from=gallery&id=… -> ask that tab for the files over a BroadcastChannel (nothing is copied)
	function fromGallery() {
		var q = new URLSearchParams(location.search), id = q.get('id');
		if (q.get('from') !== 'gallery' || !id) return false;
		try { history.replaceState(null, '', location.pathname); } catch (e) {}
		if (typeof BroadcastChannel === 'undefined') { msg('This browser can\'t take files from Gallery: drop the video here instead.'); return true; }
		var ch = new BroadcastChannel('mes-gallery-watch'), got = false, tries = 0;
		setStage('<p class="wt-loading">Getting the video from Gallery…</p>');
		ch.onmessage = function (e) {
			var d = e.data || {}; if (d.id !== id || got) return; got = true; ch.close();
			if (d.err || !d.list || !d.list.length) { setStage(''); msg('Gallery could not hand the video over. Drop it here instead.'); return; }
			addFiles(d.list, 'play', { t: d.at || 0 });
		};
		(function ask() { if (got) return; ch.postMessage({ want: id }); if (++tries < 12) setTimeout(ask, 400); else { ch.close(); setStage(''); msg('Gallery did not answer (was its tab closed?). Drop the video here instead.'); } })();
		return true;
	}

	function boot() {
		// phones with a camera notch: without viewport-fit=cover the full-screen picture is pushed off centre by the notch's width
		var vp = document.querySelector('meta[name=viewport]'); if (vp && !/viewport-fit/.test(vp.content)) vp.content += ', viewport-fit=cover';
		$('wt-player').addEventListener('pointerdown', function (e) {
			if (!spdGone && !zmGone) return;
			var r = $('wt-stage').getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom) return;
			function near(left) { var d = left ? e.clientX - r.left : r.right - e.clientX; return d >= 0 && d < 36; }
			if (spdGone && near(spdLeft())) { spdGone = false; syncSpeed(); }
			if (zmGone && near(!!S.zmL)) { zmGone = false; paintZm(); }
		}, true);
		if (window.MESPanel) window.MESPanel.add($('wt-player'), { bar: $('wt-pbtns'), stage: $('wt-stage'), onChange: function () { var pl = $('wt-player'); if (!pl.classList.contains('mes-pfill') && spdGone) spdGone = false; syncSpeed(); if (pl.classList.contains('wt-zprev') && (!pl.classList.contains('mes-pside') || pl.classList.contains('mes-pmini'))) pl.classList.remove('wt-zprev'); else if (zMode && pl.classList.contains('mes-pside') && !pl.classList.contains('mes-pmini')) pl.classList.add('wt-zprev'); zprevH(); setTimeout(applyZoom, 60); } });
		zoomLayer();
		renderList(); showMeta(); syncSpeed(); setTab(S.tab || 'q'); paintCmBtn();
		if (/[?&]debug=1/.test(location.search)) window.MESWatchDebug = { S: S, play: play, go: go, position: position, cur: function () { return cur; } };
		var fromG = fromGallery();
		var Q = W.fromQuery(location.search);
		if (Q.links.length) {
			var r = W.parseMany(Q.links.join(' '));
			if (r.items.length) {
				S.q = W.add(r.items, S.q.filter(function (x) { return !r.items.some(function (y) { return y.key === x.key; }); }));
				S.i = -1;
				if (Q.name) { var nl = W.newList(Q.name, r.items); S.lists.unshift(nl); toast('Saved under My playlists: ' + Q.name); }
				save();
				// browsers only allow sound after a click, so the first video waits for the press of its own play button
				play(S.q[0], Q.t ? { t: Q.t } : {});
			}
			try { history.replaceState(null, '', location.pathname); } catch (e) {}
		} else if (!fromG && S.i >= 0 && S.q[S.i]) {
			cur = S.q[S.i]; showMeta(); renderList();
			setStage('<div class="wt-empty"><b>' + esc(W.label(cur)) + '</b><span>' + (histRec(cur) && histRec(cur).pos > 20 && !W.done(histRec(cur)) ? 'You stopped at ' + W.fmt(histRec(cur).pos) + '.' : 'Ready to play.') + '</span><button type="button" class="tu-btn tu-btn--primary" id="wt-resume">▶&#xFE0E; ' + (histRec(cur) && histRec(cur).pos > 20 && !W.done(histRec(cur)) ? 'Continue' : 'Play') + '</button></div>');
			$('wt-resume').onclick = function () { play(cur); };
		}
		if (S.cm && cur && !$('wt-cm').innerHTML) loadComments();
	}
	/* ---------- comments (off by default; S.cm) ---------- */
	var cmGen = 0, cmState = null;
	function paintCmBtn() { var b = $('wt-cmbtn'); b.setAttribute('aria-pressed', String(!!S.cm)); b.innerHTML = '💬&#xFE0E; ' + (S.cm ? 'Hide comments' : 'Comments'); $('wt-cm').hidden = !S.cm; }
	$('wt-cmbtn').onclick = function () { S.cm = !S.cm; save(); paintCmBtn(); if (S.cm) loadComments(); else { cmGen++; $('wt-cm').innerHTML = ''; } };
	function cmText(t, md) {
		t = String(t || '');
		if (md) t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '[picture]').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*_`#>]+/g, '');
		t = t.trim(); var long = t.length > 900;
		return { html: esc(long ? t.slice(0, 900) + '…' : t).replace(/\n{3,}/g, '\n\n').replace(/\n/g, '<br>'), long: long };
	}
	function cmRow(c, site, idx) {
		var tx = cmText(c.text, c.md), canOpen = idx != null && c.rep;
		return '<li class="wt-cmi"><div class="wt-cmh"><b>' + esc(c.author || 'Someone') + '</b>' + (c.creator ? ' <span class="wt-cmc">creator</span>' : '') + (c.when ? ' <span class="wt-cmw">' + esc(c.when) + '</span>' : '') + '</div>' +
			'<div class="wt-cmt">' + tx.html + '</div><div class="wt-cmf">' + [
				c.likes ? '♥ ' + c.likes.toLocaleString() : '',
				c.replies ? (canOpen ? '<button type="button" class="wt-cmrb" data-cmrep="' + idx + '" aria-expanded="' + !!c.rOpen + '">' + (c.rOpen ? '▴ Hide ' : '▾ ') + c.replies.toLocaleString() + (c.replies === 1 ? ' reply' : ' replies') + '</button>' : (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' : '') + c.replies + (c.replies === 1 ? ' reply' : ' replies') + (c.url ? ' ↗&#xFE0E;</a>' : '')) : '',
				tx.long && c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">Read all on ' + esc(site) + ' ↗&#xFE0E;</a>' : ''
			].filter(Boolean).join(' · ') + '</div>' + (canOpen && c.rOpen ? cmReplies(c, site, idx) : '') + '</li>';
	}
	function cmReplies(c, site, idx) {
		return '<div class="wt-cmr">' + (c.rItems && c.rItems.length ? '<ul class="wt-cml">' + c.rItems.map(function (x) { return cmRow(x, site); }).join('') + '</ul>' : '') +
			(c.rErr ? '<p class="wt-cmmsg">' + esc(c.rErr) + (c.url ? ' <a href="' + esc(c.url) + '" target="_blank" rel="noopener">Open on ' + esc(site) + ' ↗&#xFE0E;</a>' : '') + '</p>' : '') +
			(c.rBusy ? '<p class="wt-cmmsg">Loading replies…</p>' : c.rMore ? '<button type="button" class="wt-cmrb" data-cmrmore="' + idx + '">More replies</button>' : '') + '</div>';
	}
	function cmLoadReplies(c, more) {
		var g = cmGen; c.rBusy = true; c.rErr = ''; cmPaint();
		c.rep(more ? c.rMore : null).then(function (r) {
			if (g !== cmGen) return; c.rBusy = false;
			c.rItems = (more ? c.rItems || [] : []).concat(r.items); c.rMore = r.more || null;
			if (!c.rItems.length) c.rErr = 'No replies could be shown here.';
			cmPaint();
		}, function () { if (g !== cmGen) return; c.rBusy = false; c.rErr = 'Could not load the replies right now.'; cmPaint(); });
	}
	function cmPaint() {
		var box = $('wt-cm'), c = cmState; if (!c) return;
		var head = '<div class="wt-cmhead"><b>Comments' + (c.count != null ? ' (' + Number(c.count).toLocaleString() + ')' : '') + '</b><span class="wt-cmsrc">from ' + esc(c.site) + '</span>' +
			(cur ? '<a class="wt-cmopen" href="' + esc(cur.u) + '" target="_blank" rel="noopener">Reply on ' + esc(c.site) + ' ↗&#xFE0E;</a>' : '') + '<button type="button" class="wt-b wt-cmhide" data-cmhide title="Hide the comments (C)">▴ Hide</button></div>';
		// the bottom button only folds the list away (and becomes "Show comments"); the top one closes the whole box
		var fold = c.items.length > 3 ? '<button type="button" class="wt-b wt-cmhide wt-cmhide2" data-cmfold aria-expanded="' + !c.fold + '">' + (c.fold ? '▾ Show comments' : '▴ Hide comments') + '</button>' : '';
		if (c.fold) { box.innerHTML = head + fold; return; }
		box.innerHTML = head + (c.msg ? '<p class="wt-cmmsg">' + c.msg + '</p>' : '') + (c.items.length ? '<ul class="wt-cml">' + c.items.map(function (x, i) { return cmRow(x, c.site, i); }).join('') + '</ul>' : '') +
			(c.more ? '<button type="button" class="tu-btn tu-btn--ghost wt-cmmore" data-cmmore' + (c.busy ? ' disabled' : '') + '>' + (c.busy ? 'Loading…' : 'Load more') + '</button>' : (c.busy ? '<p class="wt-cmmsg">Loading…</p>' : '')) + fold;
	}
	$('wt-cm').addEventListener('click', function (e) {
		if (e.target.closest('[data-cmhide]')) { var cm = $('wt-cm'), top = cm.getBoundingClientRect().top; $('wt-cmbtn').click(); if (top < 0) $('wt-player').scrollIntoView({ block: 'nearest' }); return; }
		if (e.target.closest('[data-cmfold]') && cmState) {
			cmState.fold = !cmState.fold; cmPaint();
			var fb = $('wt-cm').querySelector('[data-cmfold]'); if (fb) { fb.focus({ preventScroll: true }); if (cmState.fold) fb.scrollIntoView({ block: 'nearest' }); }
			return;
		}
		if (e.target.closest('[data-cmmore]') && cmState && cmState.more && !cmState.busy) { cmState.more(); return; }
		var b = e.target.closest('[data-cmrep],[data-cmrmore]'); if (!b || !cmState) return;
		var c = cmState.items[+(b.dataset.cmrep || b.dataset.cmrmore)]; if (!c || !c.rep || c.rBusy) return;
		if (b.dataset.cmrmore != null) { cmLoadReplies(c, true); return; }
		c.rOpen = !c.rOpen; if (c.rOpen && !c.rItems) cmLoadReplies(c, false); else cmPaint();
	});
	function hivePost(author, permlink) {
		var nodes = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];
		function tryN(i) {
			return fetch(nodes[i], { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'bridge.get_discussion', params: { author: author, permlink: permlink }, id: 1 }) })
				.then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.result) throw new Error('no answer'); return j.result; })
				.catch(function (e) { if (i + 1 < nodes.length) return tryN(i + 1); throw e; });
		}
		return tryN(0);
	}
	function loadComments() {
		var g = ++cmGen, it = cur, box = $('wt-cm'); if (!it) { box.innerHTML = '<p class="wt-cmmsg">Play a video to see its comments.</p>'; return; }
		var mode = W.mode(it), site = W.siteName(it);
		cmState = { site: site, items: [], count: null, msg: '', more: null, busy: true }; cmPaint();
		function done() { if (g === cmGen) { cmState.busy = false; cmPaint(); } }
		function fail(t) { if (g !== cmGen) return; cmState.msg = esc(t); done(); }
		if (W.isLocal(it)) { cmState.msg = 'This video is a file on your computer, so it has no comments.'; done(); return; }
		if (it.k === 'youtube') {
			var ytPage = function (c, ver) {
				cmState.busy = true; cmPaint();
				fetch('https://mes.fm/api/yt-comments?v=' + encodeURIComponent(it.id) + (c ? '&c=' + encodeURIComponent(c) + '&ver=' + encodeURIComponent(ver) : '')).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (j) {
					if (g !== cmGen) return;
					if (j.count != null) cmState.count = j.count;
					cmState.items = cmState.items.concat((j.items || []).map(function (x) { return { author: x.author, creator: x.creator, when: x.when, text: x.text, likes: x.likes, replies: x.replies, url: 'https://www.youtube.com/watch?v=' + it.id + '&lc=' + x.id, rep: x.rt ? ytRep(x.rt, j.ver) : null }; }));
					cmState.more = j.next ? function () { ytPage(j.next, j.ver); } : null;
					if (!cmState.items.length) cmState.msg = j.off ? 'Comments are turned off for this video.' : 'No comments yet.';
					done();
				}).catch(function () { fail('Could not load the comments right now.'); });
			};
			var ytRep = function (rt, ver) {
				return function (tok) {
					return fetch('https://mes.fm/api/yt-comments?r=1&v=' + encodeURIComponent(it.id) + '&c=' + encodeURIComponent(tok || rt) + '&ver=' + encodeURIComponent(ver)).then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
						.then(function (j) { return { items: (j.items || []).map(function (x) { return { author: x.author, creator: x.creator, when: x.when, text: x.text, likes: x.likes, url: 'https://www.youtube.com/watch?v=' + it.id + '&lc=' + x.id }; }), more: j.next || null }; });
				};
			};
			ytPage();
		} else if (it.k === '3speak') {
			var ap = String(it.id).split('/');
			// newer 3Speak uploads sit on a Hive post with another address (the embed answer's hivePermlink)
			speakInfo(it).then(function (i) { if (i.owner) ap[0] = i.owner; if (i.hive) ap[1] = i.hive; }, function () {}).then(function () { return hivePost(ap[0], ap[1]); }).then(function (all) {
				if (g !== cmGen) return;
				var top = Object.keys(all).map(function (k) { return all[k]; }).filter(function (p) { return p.depth === 1 && p.parent_author === ap[0] && p.parent_permlink === ap[1]; })
					.sort(function (a, b) { return (b.net_votes || (b.stats || {}).total_votes || 0) - (a.net_votes || (a.stats || {}).total_votes || 0) || String(b.created).localeCompare(String(a.created)); });
				cmState.count = top.length; cmState.site = '3Speak (Hive)';
				var hiveRow = function (p) { return { author: '@' + p.author, creator: p.author === ap[0], when: W.ago(Date.parse(p.created + 'Z')), text: p.body, md: true, likes: (p.stats || {}).total_votes || 0, replies: p.children || 0, url: 'https://peakd.com/@' + p.author + '/' + p.permlink }; };
				var kids = function (p) { return Object.keys(all).map(function (k) { return all[k]; }).filter(function (q) { return q.parent_author === p.author && q.parent_permlink === p.permlink; }).sort(function (a, b) { return String(a.created).localeCompare(String(b.created)); }); };
				cmState.items = top.map(function (p) { var r = hiveRow(p); if (r.replies) r.rep = function () { return Promise.resolve({ items: kids(p).map(function (q) { var x = hiveRow(q); x.creator = q.author === ap[0]; return x; }) }); }; return r; });
				if (!top.length) cmState.msg = 'No comments yet.';
				done();
			}).catch(function () { fail('Could not reach Hive for the comments right now.'); });
		} else if (it.k === 'odysee' && it.id) {
			var uri = 'lbry://' + String(it.id).split('/').map(function (x) { return x.replace(/:([0-9a-f]+)$/i, '#$1'); }).join('/');
			fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=resolve', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'resolve', params: { urls: [uri] }, id: 1 }) })
				.then(function (r) { return r.json(); }).then(function (j) {
					var c = j && j.result && j.result[uri]; if (!c || !c.claim_id) throw new Error();
					var odRep = function (pid) {
						return function (tok) {
							var p2 = tok || 1;
							return fetch('https://comments.odysee.tv/api/v2?m=comment.List', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'comment.List', params: { claim_id: c.claim_id, parent_id: pid, page: p2, page_size: 20, sort_by: 0, top_level: false } }) })
								.then(function (r) { return r.json(); }).then(function (k) { var r = (k && k.result) || {};
									return { items: (r.items || []).map(function (x) { return { author: x.channel_name || 'Anonymous', creator: !!x.is_creator, when: x.timestamp ? W.ago(x.timestamp * 1000) : '', text: x.comment, md: true, likes: 0, url: it.u + '?lc=' + x.comment_id }; }), more: r.total_pages && p2 < r.total_pages ? p2 + 1 : null }; });
						};
					};
					var pg = 0, odPage = function () {
						pg++; cmState.busy = true; cmPaint();
						fetch('https://comments.odysee.tv/api/v2?m=comment.List', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'comment.List', params: { claim_id: c.claim_id, page: pg, page_size: 20, sort_by: 3, top_level: true } }) })
							.then(function (r) { return r.json(); }).then(function (k) {
								if (g !== cmGen) return; var r = (k && k.result) || {};
								if (r.total_items != null) cmState.count = r.total_items;
								cmState.items = cmState.items.concat((r.items || []).map(function (x) { return { author: x.channel_name || 'Anonymous', creator: !!x.is_creator, when: x.timestamp ? W.ago(x.timestamp * 1000) : '', text: x.comment, md: true, likes: 0, replies: x.replies || 0, url: it.u + '?lc=' + x.comment_id, rep: x.replies ? odRep(x.comment_id) : null }; }));
								cmState.more = r.total_pages && pg < r.total_pages ? odPage : null;
								if (!cmState.items.length) cmState.msg = 'No comments yet.';
								done();
							}).catch(function () { fail('Could not load the comments right now.'); });
					};
					odPage();
				}).catch(function () { fail('Could not find this video on Odysee.'); });
		} else {
			cmState.msg = esc(site) + ' comments can only be read on ' + esc(site) + ': <a href="' + esc(it.u) + '" target="_blank" rel="noopener">open the video there ↗&#xFE0E;</a>'; done();
		}
	}

	/* ☁ Sync & backup (sync.js): it reads / replaces the shared lists through this */
	function applySnap(d) {
		var ck = cur && cur.key;
		function keepLocal(oldL, newL) { var out = (newL || []).slice(); (oldL || []).forEach(function (x, i) { if (W.isLocal(x) && W.indexOf(out, x.key) < 0) out.splice(Math.min(i, out.length), 0, x); }); return out; }
		var oldLists = {}; S.lists.forEach(function (l) { oldLists[l.id] = l.items; });
		S.q = keepLocal(S.q, d.q); S.saved = keepLocal(S.saved, d.saved); S.chans = d.chans || []; if (d.hist) S.hist = keepLocal(S.hist, d.hist);
		S.lists = (d.lists || []).map(function (l) { if (oldLists[l.id]) l.items = keepLocal(oldLists[l.id], l.items); return l; });
		S.i = ck ? W.indexOf(S.q, ck) : -1; if (S.i >= 0) cur = S.q[S.i];
		if (openList && !W.findList(S.lists, openList)) openList = null;
		save(); renderList(); renderChans(); showMeta();
	}
	function upsertList(src, name, items) {
		var old = null; S.lists.forEach(function (l) { if (l.src === src) old = l; });
		if (old) { old.items = items.slice(0, W.MAX_LIST); if (name) old.name = String(name).slice(0, 80); return old; }
		var nl = W.newList(name || 'YouTube playlist', items); nl.src = src; S.lists.unshift(nl); return nl;
	}
	var ytApi = (window.WTYouTube && window.WTYouTube({ S: S, esc: esc, toast: toast, upsertList: upsertList, changed: function () { save(); renderList(); } })) || {};
	if (WHOST && WHOST.ready) WHOST.ready({ addFiles: addFiles, toast: toast, pause: function () { var v = $('wt-stage').querySelector('video'); if (v) v.pause(); else if (yt && yt.pauseVideo) try { yt.pauseVideo(); } catch (e) {} } });
	if (window.WTSync) window.WTSync({ S: S, esc: esc, toast: toast, save: save, apply: applySnap, onSave: function (f) { saveHooks.push(f); } });
	if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot);
})();
