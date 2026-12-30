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
		this.mus = opts.music === false ? null : new Music(sr);
		this.last = new Float32Array(this.NB);          // newest column in dB (live spectrum)
	}
	Y.SPEC_FLOOR = -110;                                  // dBFS mapped to 0 in the spectrogram bytes; 0 dBFS -> 255
	Analyzer.prototype.feed = function (ch) {
		var nch = this.nch, len = ch[0].length, i, c, x;
		var A = ch[0], B = nch > 1 ? (ch[1] || ch[0]) : null, k1 = this.k1, k2 = this.k2, SB = this.SB, WB = this.WB;
		var thr = this.clipLim, tph = this.tph, H2 = 2 * TP_H;
		if (this.mus) this.mus.feed(A, B);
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

	/* ---------- the music: tempo, key, notes, where the sound sits ----------
	   Fed with the mono mix. Low-passed and thinned to about 11-12 kHz, then (1) onset strength about 90 times a second (512-point FFT, rise of the
	   log spectrum) for the tempo and (2) an 8192-point FFT (about 1.4 Hz per bin) for the notes. Small and streaming, like the rest. */
	function Music(sr) {
		this.D = Math.max(1, Math.floor(sr / 11000)); this.sr = sr / this.D; this.di = 0;
		var w0 = 2 * Math.PI * Math.min(4300, sr * 0.4) / sr, q = [0.5412, 1.3066], c = Math.cos(w0);   // 4th-order Butterworth
		this.lp = q.map(function (Q) { var al = Math.sin(w0) / (2 * Q), a0 = 1 + al; return [(1 - c) / 2 / a0, (1 - c) / a0, -2 * c / a0, (1 - al) / a0]; });
		this.st = new Float64Array(8);
		this.ON = 512; this.OH = 128; this.CN = 8192; this.CH = 8192;
		this.ob = new Float64Array(this.CN); this.oi = 0; this.count = 0;           // ring of the last CN thinned samples
		this.env = new Grow(Float32Array); this.prev = null; this.chroma = new Float64Array(36); this.frames = 0; this.tc = 0; this.ts = 0;
		this.w1 = hann(this.ON); this.w2 = hann(this.CN);
		this.r1 = new Float64Array(this.ON); this.i1 = new Float64Array(this.ON); this.r2 = new Float64Array(this.CN); this.i2 = new Float64Array(this.CN); this.mag = new Float64Array(this.CN / 2);
	}
	function hann(n) { var w = new Float64Array(n); for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); return w; }
	Music.prototype.feed = function (A, B) {
		var s = this.st, p = this.lp[0], r = this.lp[1], n = A.length, M = this.CN - 1, D = this.D, di = this.di, ob = this.ob;
		var p0 = p[0], p2 = p[2], p3 = p[3], r0 = r[0], r2 = r[2], r3 = r[3], s0 = s[0], s1 = s[1], s2 = s[2], s3 = s[3], s6 = s[6], s7 = s[7];   // locals: this runs for every sample
		for (var i = 0; i < n; i++) {
			var x = B ? (A[i] + B[i]) * 0.5 : A[i]; if (x !== x) x = 0;
			var y = p0 * (x + 2 * s0 + s1) - p2 * s2 - p3 * s3; s1 = s0; s0 = x;
			var z = r0 * (y + 2 * s2 + s3) - r2 * s6 - r3 * s7; s3 = s2; s2 = y; s7 = s6; s6 = z;
			if (++di < D) continue; di = 0;
			ob[this.oi] = z; this.oi = (this.oi + 1) & M; this.count++;
			if (this.count % 256 === 0 && this.count >= 1024) this._onset();
			if (this.count % this.CH === 0) this._notes();
		}
		this.di = di; s[0] = s0; s[1] = s1; s[2] = s2; s[3] = s3; s[6] = s6; s[7] = s7;
	};
	/* two frames at once: one in the real part, the next in the imaginary part of the same FFT */
	Music.prototype._onset = function () {
		var N = this.ON, M = this.CN - 1, o1 = this.oi - N - this.OH, o2 = this.oi - N, re = this.r1, im = this.i1, i, h = N / 2, first = !this.prev, pv = this.prev || (this.prev = new Float64Array(h)), s1 = 0, s2 = 0;
		for (i = 0; i < N; i++) { var w = this.w1[i]; re[i] = this.ob[(o1 + i) & M] * w; im[i] = this.ob[(o2 + i) & M] * w; }
		Y.fft(re, im);
		for (i = 1; i < h; i++) {
			var a = re[i], b = im[i], c = re[N - i], d = im[N - i], ar = (a + c) / 2, ai = (b - d) / 2, br = (b + d) / 2, bi = (c - a) / 2;
			var v1 = Math.log(1 + 2.5 * Math.sqrt(ar * ar + ai * ai)), v2 = Math.log(1 + 2.5 * Math.sqrt(br * br + bi * bi)), d1 = v1 - pv[i], d2 = v2 - v1;
			if (d1 > 0) s1 += d1; if (d2 > 0) s2 += d2; pv[i] = v2;
		}
		this.env.push(first ? 0 : s1); this.env.push(s2);
	};
	Music.prototype._notes = function () {
		var N = this.CN, M = N - 1, re = this.r2, im = this.i2, m = this.mag, i, k, tot = 0, add = [];
		for (i = 0; i < N; i++) { re[i] = this.ob[(this.oi + i) & M] * this.w2[i]; im[i] = 0; }
		Y.fft(re, im);
		var lo = Math.max(2, Math.floor(60 * N / this.sr)), hi = Math.min(N / 2 - 2, Math.ceil(2000 * N / this.sr)), mx = 0;
		for (i = lo - 1; i <= hi + 1; i++) { m[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]) / (N / 4); if (m[i] > mx) mx = m[i]; }
		if (mx < 1e-4) return;                                   // silence
		for (i = lo; i <= hi; i++) if (m[i] > m[i - 1] && m[i] >= m[i + 1] && m[i] > mx * 0.03) {
			var a = m[i - 1], b = m[i], c = m[i + 1], den = a - 2 * b + c, f = (i + (den ? 0.5 * (a - c) / den : 0)) * this.sr / N, w = Math.sqrt(b);
			var pt = 12 * Math.log(f / 440) / Math.LN2 + 69; add.push([pt, w]); tot += w;
		}
		if (!tot) return;
		var gain = Math.sqrt(mx) / tot;
		for (k = 0; k < add.length; k++) {
			var bin = ((Math.round(add[k][0] * 3) % 36) + 36) % 36, g = add[k][1] * gain, ph = 2 * Math.PI * add[k][0];
			this.chroma[bin] += g; this.tc += g * Math.cos(ph); this.ts += g * Math.sin(ph);
		}
		this.frames++;
	};
	Y.NOTES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
	var MAJ = [6.6, 2.0, 3.5, 2.3, 4.6, 4.0, 2.5, 5.2, 2.4, 3.7, 2.3, 3.4], MIN = [6.5, 2.7, 3.5, 5.4, 2.6, 3.5, 2.5, 5.2, 4.0, 2.7, 4.3, 3.2];
	function corr(a, b, rot) { var ma = 0, mb = 0, i, x = 0, y = 0, z = 0; for (i = 0; i < 12; i++) { ma += a[i]; mb += b[i]; } ma /= 12; mb /= 12; for (i = 0; i < 12; i++) { var p = a[(i + rot) % 12] - ma, q = b[i] - mb; x += p * q; y += p * p; z += q * q; } return y > 0 ? x / Math.sqrt(y * z) : 0; }
	/* 12 note strengths (any scale) -> the best key, the runner-up, and how sure (0-1) */
	Y.keyOf = function (ch) {
		var all = [];
		for (var t = 0; t < 12; t++) { all.push({ tonic: t, minor: false, r: corr(ch, MAJ, t) }); all.push({ tonic: t, minor: true, r: corr(ch, MIN, t) }); }
		all.sort(function (a, b) { return b.r - a.r; });
		var k = all[0], rel = k.minor ? (k.tonic + 3) % 12 : (k.tonic + 9) % 12;
		var next = all.filter(function (x, i) { return i && !(x.minor !== k.minor && x.tonic === rel); })[0];
		/* DJ wheel: 8B = C major, 8A = A minor, a fifth up = the next number */
		var maj = k.minor ? rel : k.tonic, num = (maj * 7 + 7) % 12 + 1;
		return { tonic: k.tonic, minor: k.minor, name: Y.NOTES[k.tonic] + (k.minor ? " minor" : " major"), relative: Y.NOTES[rel] + (k.minor ? " major" : " minor"), second: all[1], wheel: num + (k.minor ? "A" : "B"), r: k.r, sure: k.r < 0.45 ? 0 : Math.max(0, Math.min(1, (k.r - next.r) * 5 + (k.r - 0.45))) };
	};
	/* onset strengths (fps per second) -> { bpm, r } : r = how well the pattern repeats at 1, 2, 4 and 8 beats (0-1) */
	Y.tempoOf = function (env, fps) {
		var n = env.length, i, l; if (n < fps * 6) return null;
		if (n > fps * 480) { var s0 = Math.floor((n - fps * 480) / 2); env = env.subarray(s0, s0 + Math.floor(fps * 480)); n = env.length; }
		var x = new Float64Array(n), W = Math.round(fps * 0.5), sum = 0, cs = new Float64Array(n + 1), e = 0;
		for (i = 0; i < n; i++) cs[i + 1] = cs[i] + env[i];
		for (i = 0; i < n; i++) { var a = Math.max(0, i - W), b = Math.min(n, i + W + 1), v = env[i] - (cs[b] - cs[a]) / (b - a); x[i] = v > 0 ? v : 0; sum += x[i]; }
		sum /= n; for (i = 0; i < n; i++) { x[i] -= sum; e += x[i] * x[i]; }
		if (!(e > 0)) return null;
		var L = Math.min(Math.floor(n * 0.6), Math.ceil(fps * 60 / 50 * 8) + 2), R = new Float64Array(L + 1);
		for (l = 1; l <= L; l++) { var q = 0; for (i = l; i < n; i++) q += x[i] * x[i - l]; R[l] = q / e * n / (n - l); }
		var at = function (t) { var j = Math.floor(t), f = t - j; return j < 1 || j + 1 > L ? NaN : R[j] + f * (R[j + 1] - R[j]); };
		var rep = function (bpm) { var lag = 60 * fps / bpm, s = 0, c = 0; [1, 2, 4, 8].forEach(function (m) { var v = at(m * lag); if (v === v) { s += v; c++; } }); return c ? s / c : 0; };
		var best = null, step = function (a, b, d) { for (var t = a; t <= b; t += d) { var o = Math.log(t / 118) / Math.LN2 / 0.95, sc = rep(t) * Math.exp(-0.5 * o * o); if (!best || sc > best.sc) best = { sc: sc, bpm: t }; } };
		step(50, 210, 0.2); var c0 = best.bpm; best = null; step(c0 - 0.5, c0 + 0.5, 0.02);
		return { bpm: best.bpm, r: rep(best.bpm) };
	};
	Y.BANDS = [{ id: "sub", name: "Deep bass", lo: 20, hi: 60 }, { id: "bass", name: "Bass", lo: 60, hi: 250 }, { id: "low", name: "Low mids", lo: 250, hi: 1000 }, { id: "mid", name: "Mids", lo: 1000, hi: 4000 }, { id: "high", name: "Highs", lo: 4000, hi: 10000 }, { id: "air", name: "Top end", lo: 10000, hi: 20000 }];
	/* share of the energy per band, and where the sound stops (Hz) */
	Analyzer.prototype.balance = function () {
		var P = this.ltas, n = this.ltasN, bw = this.sr / this.FN, half = this.FN / 2, i, all = 0, out = Y.BANDS.map(function (b) { return { id: b.id, name: b.name, lo: b.lo, hi: b.hi, share: 0 }; });
		for (i = 1; i <= half; i++) { var f = i * bw; if (f < 20 || f > 20000) continue; all += P[i]; for (var k = 0; k < out.length; k++) if (f < out[k].hi || k === out.length - 1) { out[k].share += P[i]; break; } }
		if (!n || !(all > 0)) return { bands: out, top: 0 };
		out.forEach(function (b) { b.share /= all; });
		var lev = function (a, b) { var s = 0, c = 0; for (var j = Math.max(1, Math.floor(a / bw)); j <= Math.min(half, Math.ceil(b / bw)); j++) { s += P[j]; c++; } return c ? pdb(s / c / n) : -Infinity; };
		var peak = -Infinity, t; for (t = 0; t < this.sr / 2; t += 250) peak = Math.max(peak, lev(t, t + 250));
		for (t = this.sr / 2 - 250; t > 250; t -= 250) { var v = lev(t, t + 250); if (v > -105 && v > peak - 75) break; }
		return { bands: out, top: Math.min(this.sr / 2, t + 250) };
	};
	Analyzer.prototype.music = function () {
		if (this.mres) return this.mres;                         // worked out before it was handed over (see pack)
		var m = this.mus; if (!m) return null;
		var ch = new Float64Array(12), off = m.tc || m.ts ? Math.atan2(m.ts, m.tc) / (2 * Math.PI) : 0, mx = 0, i;
		for (i = 0; i < 36; i++) ch[((Math.round(i / 3 - off) % 12) + 12) % 12] += m.chroma[i];
		for (i = 0; i < 12; i++) mx = Math.max(mx, ch[i]);
		if (mx > 0) for (i = 0; i < 12; i++) ch[i] /= mx;
		var tp = Y.tempoOf(m.env.view(), m.sr / m.OH), bal = this.balance();
		return { notes: Array.prototype.slice.call(ch), key: m.frames >= 4 && mx > 0 ? Y.keyOf(ch) : null, tempo: tp, steady: !!tp && tp.r >= Y.BEAT_MIN, tuning: 440 * Math.pow(2, off / 12), bands: bal.bands, top: bal.top };
	};
	/* before the analyzer goes from a worker to a page: keep the plain answers, drop what can't be copied */
	Analyzer.prototype.settleMusic = function () { this.mres = this.music(); this.mus = null; };
	Y.BEAT_MIN = 0.12;
	Y.musicText = function (m) {
		if (!m) return ""; var o = [];
		if (m.steady) o.push("Tempo: about " + Math.round(m.tempo.bpm) + " BPM");
		if (m.key && m.key.sure > 0) o.push("Key: " + (m.key.sure < 0.25 ? "perhaps " : "") + m.key.name + " (same notes as " + m.key.relative + ")");
		o.push("Balance: " + m.bands.map(function (b) { return b.name.toLowerCase() + " " + Math.round(b.share * 100) + "%"; }).join(", "));
		if (m.top) o.push("Sound reaches up to about " + (m.top / 1000).toFixed(1) + " kHz");
		return o.join("\n");
	};
	/* a short tune made here (nobody's recording): 120 BPM, C major, drums + bass + chords + melody. -> [left, right] */
	Y.demoTune = function (sr) {
		var beat = 0.5, bars = 8, n = Math.round(sr * beat * 4 * bars), L = new Float32Array(n), R = new Float32Array(n), seed = 7;
		var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
		var add = function (t, len, fn, pan) { var a = Math.round(t * sr), m = Math.min(n, a + Math.round(len * sr)), gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4); for (var i = a; i < m; i++) { var v = fn((i - a) / sr); L[i] += v * gl; R[i] += v * gr; } };
		var hz = function (m) { return 440 * Math.pow(2, (m - 69) / 12); }, TP2 = 2 * Math.PI;
		var chords = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], mel = [76, 79, 84, 79, 74, 79, 83, 79, 72, 76, 81, 76, 77, 81, 84, 72];
		for (var b = 0; b < bars; b++) {
			var t0 = b * beat * 4, c = chords[b % 4], quiet = b < 2;
			c.forEach(function (m, k) { var f = hz(m); add(t0, beat * 4, function (t) { return 0.075 * Math.min(1, t * 12) * Math.exp(-t * 0.7) * (Math.sin(TP2 * f * t) + 0.4 * Math.sin(TP2 * 2 * f * t) + 0.2 * Math.sin(TP2 * 3 * f * t)); }, (k - 1) * 0.6); });
			for (var q = 0; q < 4; q++) {
				var tq = t0 + q * beat, mf = hz(mel[(b % 4) * 4 + q]), bf = hz(c[0] - 24 + (q === 3 ? 12 : 0));
				add(tq, beat * 0.95, function (t) { return 0.2 * Math.min(1, t * 200) * Math.exp(-t * 3) * (Math.sin(TP2 * bf * t) + 0.35 * Math.sin(TP2 * 2 * bf * t)); }, 0);
				if (b >= 4) add(tq, beat, function (t) { return 0.1 * Math.min(1, t * 150) * Math.exp(-t * 5) * (Math.sin(TP2 * mf * t) + 0.25 * Math.sin(TP2 * 3 * mf * t)); }, 0.25);
				if (quiet) continue;
				add(tq, 0.25, function (t) { return 0.42 * Math.exp(-t * 16) * Math.sin(TP2 * (48 * t + 5 * (1 - Math.exp(-t * 28)) )); }, 0);
				if (q % 2) add(tq, 0.2, function (t) { return 0.13 * Math.exp(-t * 24) * rnd(); }, -0.1);
				add(tq + beat / 2, 0.06, function (t) { return 0.06 * Math.exp(-t * 70) * rnd(); }, 0.4);
			}
		}
		for (var z = 0; z < n; z++) { L[z] *= 1.5; R[z] *= 1.5; }
		return [L, R];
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
	Y.reportText = function (s, title, mus) {
		var L = [];
		if (title) L.push(title);
		L.push("Length " + Y.fmtTime(s.duration) + ", " + s.sampleRate + " Hz, " + (s.channels === 2 ? "stereo" : "mono"));
		L.push("Integrated loudness " + Y.fmtDb(s.integrated) + " LUFS");
		L.push("True peak " + Y.fmtDb(s.truePeak) + " dBTP, sample peak " + Y.fmtDb(s.samplePeak) + " dBFS");
		L.push("Loudness range " + (s.range || 0).toFixed(1) + " LU, max short-term " + Y.fmtDb(s.shortTermMax) + " LUFS, max momentary " + Y.fmtDb(s.momentaryMax) + " LUFS");
		L.push("RMS " + Y.fmtDb(s.rms) + " dBFS, noise floor " + Y.fmtDb(s.noiseFloor) + " dBFS, clipped spots " + s.clips);
		L.push(s.stereo.text);
		if (mus) L.push(Y.musicText(mus));
		return L.join("\n") + "\n(measured with mes.fm/youtube-audio)\n";
	};

	Y.Analyzer = Analyzer;
	root.MESYA = Y;
	if (typeof module === "object" && module.exports) module.exports = Y;
})(typeof window !== "undefined" ? window : this);
