/* MES Image Converter helpers -- pure code shared by mes.fm/image-converter and mes.fm/photo-editor (lib_from), node-testable:
 * node tool_apps_src/image-converter-tests.js. Formats, output sizes, file names, a store-only ZIP writer / reader (crc32). */
var MESImg = (function () {
	"use strict";
	var FORMATS = {
		jpg: { mime: "image/jpeg", ext: "jpg", name: "JPEG", lossy: true, alpha: false },
		png: { mime: "image/png", ext: "png", name: "PNG", lossy: false, alpha: true },
		webp: { mime: "image/webp", ext: "webp", name: "WebP", lossy: true, alpha: true }
	};
	function extOf(name) { var m = /\.([A-Za-z0-9]+)$/.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
	function baseName(name) { return String(name || "image").replace(/^.*[\\\/]/, "").replace(/\.[A-Za-z0-9]+$/, "") || "image"; }
	function cleanFileName(s) { return String(s).replace(/[\\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 150) || "image"; }
	/* output size: mode "keep" | "width" | "height" | "box" | "percent"; never enlarges unless `enlarge` */
	function fitSize(w, h, o) {
		o = o || {}; var mode = o.mode || "keep", s = 1;
		if (mode === "width" && o.w > 0) s = o.w / w;
		else if (mode === "height" && o.h > 0) s = o.h / h;
		else if (mode === "box" && (o.w > 0 || o.h > 0)) s = Math.min(o.w > 0 ? o.w / w : Infinity, o.h > 0 ? o.h / h : Infinity);
		else if (mode === "percent" && o.p > 0) s = o.p / 100;
		if (!o.enlarge && s > 1) s = 1;
		return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scale: s };
	}
	/* de-duplicate names inside one batch / ZIP: a.jpg, a (2).jpg, a (3).jpg */
	function uniqueName(name, used) {
		var key = name.toLowerCase();
		if (!used[key]) { used[key] = 1; return name; }
		var ext = extOf(name), base = ext ? name.slice(0, -ext.length - 1) : name, n = ++used[key], cand;
		do { cand = base + " (" + n + ")" + (ext ? "." + ext : ""); n++; } while (used[cand.toLowerCase()]);
		used[cand.toLowerCase()] = 1; return cand;
	}
	/* output file name: pattern with {name}, {n} (1-based), {w}, {h}; falls back to name + suffix */
	function outName(pattern, file, n, fmt, w, h) {
		var base = baseName(file);
		var p = (pattern && pattern.indexOf("{") >= 0) ? pattern : (base + (pattern || ""));
		p = p.replace(/\{name\}/g, base).replace(/\{n\}/g, String(n)).replace(/\{w\}/g, String(w || "")).replace(/\{h\}/g, String(h || ""));
		return cleanFileName(p) + "." + FORMATS[fmt].ext;
	}
	function formatBytes(b) {
		if (b < 1024) return b + " B";
		if (b < 1048576) return (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB";
		return (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + " MB";
	}
	var CRC = null;
	function crc32(u8) {
		if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
		var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
		return (crc ^ 0xFFFFFFFF) >>> 0;
	}
	function utf8(s) { return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s) : Uint8Array.from(unescape(encodeURIComponent(s)), function (c) { return c.charCodeAt(0); }); }
	/* ZIP, "store" method only (images are already compressed): files = [{name, data: Uint8Array}] -> Uint8Array */
	function zipStore(files, when) {
		var d = when || new Date(), dt = ((d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()) & 0xFFFF, tm = (d.getHours() << 11 | d.getMinutes() << 5 | (d.getSeconds() >> 1)) & 0xFFFF;
		var parts = [], central = [], offset = 0;
		files.forEach(function (f) {
			var nm = utf8(f.name), crc = crc32(f.data), size = f.data.length;
			var lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
			lh.setUint16(10, tm, true); lh.setUint16(12, dt, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
			parts.push(new Uint8Array(lh.buffer), nm, f.data);
			var ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
			ch.setUint16(12, tm, true); ch.setUint16(14, dt, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, nm.length, true);
			ch.setUint32(42, offset, true);
			central.push(new Uint8Array(ch.buffer), nm);
			offset += 30 + nm.length + size;
		});
		var csize = 0; central.forEach(function (c) { csize += c.length; });
		var end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
		var all = parts.concat(central, [new Uint8Array(end.buffer)]), total = 0; all.forEach(function (p) { total += p.length; });
		var out = new Uint8Array(total), pos = 0; all.forEach(function (p) { out.set(p, pos); pos += p.length; });
		return out;
	}
	/* read a stored-only ZIP (the ones zipStore() writes) -> [{name, data}] ; returns null when it is not one */
	function zipRead(u8) {
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), i = u8.length - 22;
		while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
		if (i < 0) return null;
		var n = dv.getUint16(i + 10, true), p = dv.getUint32(i + 16, true), out = [], dec = new TextDecoder();
		for (var k = 0; k < n; k++) {
			if (dv.getUint32(p, true) !== 0x02014b50) return null;
			var method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
			if (method !== 0) return null;
			var name = dec.decode(u8.subarray(p + 46, p + 46 + nl)), lnl = dv.getUint16(lo + 26, true), lel = dv.getUint16(lo + 28, true), st = lo + 30 + lnl + lel;
			out.push({ name: name, data: u8.subarray(st, st + csz) });
			p += 46 + nl + el + cl;
		}
		return out;
	}
	/* ---------- hand pictures from one MES tool to another in the same browser (round 10: Photo Editor <-> Compressor <-> Image Converter) ----------
	 * The pictures go through IndexedDB "mes-handoff" (same site, never uploaded) under a random id; the other page is opened with ?handoff=<id> and
	 * takes them (they are deleted when taken, and anything older than an hour is cleared). send() opens the new tab inside the click so pop-up
	 * blockers allow it, then points it at the page once the pictures are stored. */
	var HDB = "mes-handoff";
	function hdb() { return new Promise(function (res, rej) { if (typeof indexedDB === "undefined") { rej(new Error("no IndexedDB")); return; } var r = indexedDB.open(HDB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function htx(mode, fn) { return hdb().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction("h", mode), st = t.objectStore("h"), out = fn(st); t.oncomplete = function () { db.close(); res(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { db.close(); rej(t.error); }; }); }); }
	function handoffPut(files) {
		var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), list = (files || []).map(function (f) { return { name: f.name || "picture.png", type: f.type || (f.blob && f.blob.type) || "image/png", blob: f.blob || f }; });
		return htx("readwrite", function (st) { var c = st.openCursor(); c.onsuccess = function () { var cur = c.result; if (!cur) return; if (!cur.value || Date.now() - cur.value.t > 3600e3) cur.delete(); cur.continue(); }; st.put({ t: Date.now(), files: list }, id); }).then(function () { return id; });
	}
	function handoffTake(id) {
		var got = null; return htx("readwrite", function (st) { var g = st.get(String(id)); g.onsuccess = function () { got = g.result || null; if (got) st.delete(String(id)); }; }).then(function () {
			if (!got) return []; return got.files.map(function (f) { try { return new File([f.blob], f.name, { type: f.type }); } catch (e) { var b = f.blob; b.name = f.name; return b; } });
		});
	}
	/* to = "/photo" | "/compress" | "/image-converter"; files = [File or {blob, name}]. Returns a promise; onBlocked(url) is called when no tab could open. */
	function handoffSend(to, files, onBlocked) {
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		return handoffPut(files).then(function (id) { var url = to + (to.indexOf("?") < 0 ? "?" : "&") + "handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; } else if (onBlocked) onBlocked(url); else location.href = url; return id; }, function (e) { if (w) w.close(); throw e; });
	}
	/* the pictures handed to this page (?handoff=<id>), and the address cleaned so a reload doesn't ask again */
	function handoffReceive() {
		if (typeof location === "undefined") return Promise.resolve([]); var m = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m) return Promise.resolve([]);
		try { var u = new URL(location.href); u.searchParams.delete("handoff"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) {}
		return handoffTake(m[1]).catch(function () { return []; });
	}
	var api = { FORMATS: FORMATS, extOf: extOf, baseName: baseName, cleanFileName: cleanFileName, fitSize: fitSize, uniqueName: uniqueName, outName: outName, formatBytes: formatBytes, crc32: crc32, zipStore: zipStore, zipRead: zipRead, handoffPut: handoffPut, handoffTake: handoffTake, handoffSend: handoffSend, handoffReceive: handoffReceive };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	return api;
})();

/* MESSfx: retro game sound effects (a port of the sfxr synth by Tomas Pettersson, via jsfxr by Chris McCormick, Unlicense).
   Pure maths, works in node: synth(params) -> {samples: Float32Array at 44100 Hz, pitch: Float32Array (Hz every 256 samples)}.
   Params are numbers 0..1 (or -1..1 for the "signed" ones); wave 0 square, 1 saw, 2 sine, 3 noise, 4 triangle.
   Presets / random / mutate use a seeded random (mulberry32), so the same seed always gives the same sound. */
(function (root) {
  "use strict";
  var RATE = 44100;
  // [key, label, group, signed, default]
  var PARAMS = [
    ["wave", "Wave", "Wave", false, 0],
    ["attack", "Attack", "Envelope", false, 0],
    ["sustain", "Sustain", "Envelope", false, 0.3],
    ["punch", "Punch", "Envelope", false, 0],
    ["decay", "Decay", "Envelope", false, 0.4],
    ["freq", "Start frequency", "Frequency", false, 0.3],
    ["freqLimit", "Lowest frequency", "Frequency", false, 0],
    ["slide", "Slide", "Frequency", true, 0],
    ["dslide", "Delta slide", "Frequency", true, 0],
    ["vibDepth", "Vibrato depth", "Vibrato", false, 0],
    ["vibSpeed", "Vibrato speed", "Vibrato", false, 0],
    ["arpMod", "Change amount", "Arpeggio", true, 0],
    ["arpSpeed", "Change speed", "Arpeggio", false, 0],
    ["duty", "Square duty", "Duty", false, 0],
    ["dutySweep", "Duty sweep", "Duty", true, 0],
    ["repeat", "Repeat speed", "Retrigger", false, 0],
    ["phaOffset", "Flanger offset", "Flanger", true, 0],
    ["phaSweep", "Flanger sweep", "Flanger", true, 0],
    ["lpf", "Low-pass cutoff", "Filters", false, 1],
    ["lpfSweep", "Low-pass sweep", "Filters", true, 0],
    ["lpfRes", "Low-pass resonance", "Filters", false, 0],
    ["hpf", "High-pass cutoff", "Filters", false, 0],
    ["hpfSweep", "High-pass sweep", "Filters", true, 0],
    ["vol", "Volume", "Volume", false, 0.5]
  ];
  var KEYS = PARAMS.map(function (p) { return p[0]; });
  var WAVES = ["Square", "Saw", "Sine", "Noise", "Triangle"];

  function defaults() { var o = {}; PARAMS.forEach(function (p) { o[p[0]] = p[4]; }); return o; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function clean(p) {
    var o = defaults();
    if (!p) return o;
    PARAMS.forEach(function (d) {
      var v = Number(p[d[0]]);
      if (!isFinite(v)) return;
      if (d[0] === "wave") o.wave = clamp(Math.round(v), 0, 4);
      else o[d[0]] = clamp(v, d[3] ? -1 : 0, 1);
    });
    return o;
  }

  function rng(seed) {
    var a = (typeof seed === "number" ? seed : hashStr(String(seed))) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* The synth. opt.seed fixes the noise; opt.maxSeconds caps the length (default 10). */
  function synth(params, opt) {
    opt = opt || {};
    var P = clean(params), R = rng(opt.seed == null ? 1 : opt.seed);
    var maxN = Math.floor((opt.maxSeconds || 10) * RATE);
    var fperiod, fmaxperiod, fslide, fdslide, period, squareDuty, squareSlide, arpMod, arpTime, arpLimit;
    var fltp, fltdp, fltw, fltwD, fltdmp, fltphp, flthp, flthpD, vibPhase, vibSpeed, vibAmp;
    var envVol, envStage, envTime, envLen, fphase, fdphase, iphase, ipp, phaser, noise, repTime, repLimit, phase = 0;
    function reset(restart) {
      fperiod = 100 / (P.freq * P.freq + 0.001);
      fmaxperiod = 100 / (P.freqLimit * P.freqLimit + 0.001);
      fslide = 1 - Math.pow(P.slide, 3) * 0.01;
      fdslide = -Math.pow(P.dslide, 3) * 0.000001;
      squareDuty = 0.5 - P.duty * 0.5;
      squareSlide = -P.dutySweep * 0.00005;
      arpMod = P.arpMod >= 0 ? 1 - P.arpMod * P.arpMod * 0.9 : 1 + P.arpMod * P.arpMod * 10;
      arpTime = 0;
      arpLimit = Math.floor(Math.pow(1 - P.arpSpeed, 2) * 20000 + 32);
      if (P.arpSpeed === 1) arpLimit = 0;
      if (!restart) {
        fltp = 0; fltdp = 0;
        fltw = Math.pow(P.lpf, 3) * 0.1;
        fltwD = 1 + P.lpfSweep * 0.0001;
        fltdmp = 5 / (1 + P.lpfRes * P.lpfRes * 20) * (0.01 + fltw);
        if (fltdmp > 0.8) fltdmp = 0.8;
        fltphp = 0;
        flthp = P.hpf * P.hpf * 0.1;
        flthpD = 1 + P.hpfSweep * 0.0003;
        vibPhase = 0;
        vibSpeed = P.vibSpeed * P.vibSpeed * 0.01;
        vibAmp = P.vibDepth * 0.5;
        envVol = 0; envStage = 0; envTime = 0;
        envLen = [Math.max(1, Math.floor(P.attack * P.attack * 100000)), Math.max(1, Math.floor(P.sustain * P.sustain * 100000)), Math.max(1, Math.floor(P.decay * P.decay * 100000))];
        fphase = P.phaOffset * P.phaOffset * 1020; if (P.phaOffset < 0) fphase = -fphase;
        fdphase = P.phaSweep * P.phaSweep; if (P.phaSweep < 0) fdphase = -fdphase;
        iphase = Math.abs(Math.floor(fphase));
        ipp = 0;
        phaser = new Float32Array(1024);
        noise = new Float32Array(32);
        for (var i = 0; i < 32; i++) noise[i] = R() * 2 - 1;
        repTime = 0;
        repLimit = Math.floor(Math.pow(1 - P.repeat, 2) * 20000 + 32);
        if (P.repeat === 0) repLimit = 0;
      }
    }
    reset(false);
    var total = Math.min(maxN, envLen[0] + envLen[1] + envLen[2] + 2);
    var out = new Float32Array(total), pitch = new Float32Array(Math.ceil(total / 256) + 1);
    var n = 0, gain = 2 * P.vol * 0.05 / 8;
    for (; n < total; n++) {
      if (repLimit !== 0 && ++repTime >= repLimit) { repTime = 0; reset(true); }
      arpTime++;
      if (arpLimit !== 0 && arpTime >= arpLimit) { arpLimit = 0; fperiod *= arpMod; }
      fslide += fdslide;
      fperiod *= fslide;
      if (fperiod > fmaxperiod) { fperiod = fmaxperiod; if (P.freqLimit > 0) break; }
      var rfperiod = fperiod;
      if (vibAmp > 0) { vibPhase += vibSpeed; rfperiod = fperiod * (1 + Math.sin(vibPhase) * vibAmp); }
      period = Math.floor(rfperiod); if (period < 8) period = 8;
      squareDuty += squareSlide; if (squareDuty < 0) squareDuty = 0; if (squareDuty > 0.5) squareDuty = 0.5;
      envTime++;
      if (envTime > envLen[envStage]) { envTime = 0; envStage++; if (envStage === 3) break; }
      if (envStage === 0) envVol = envTime / envLen[0];
      else if (envStage === 1) envVol = 1 + (1 - envTime / envLen[1]) * 2 * P.punch;
      else envVol = 1 - envTime / envLen[2];
      fphase += fdphase;
      iphase = Math.abs(Math.floor(fphase)); if (iphase > 1023) iphase = 1023;
      if (flthpD !== 0) { flthp *= flthpD; if (flthp < 0.00001) flthp = 0.00001; if (flthp > 0.1) flthp = 0.1; }
      if ((n & 255) === 0) pitch[n >> 8] = RATE * 8 / period;
      var ss = 0;
      for (var si = 0; si < 8; si++) {
        var s = 0;
        phase++;
        if (phase >= period) { phase %= period; if (P.wave === 3) for (var k = 0; k < 32; k++) noise[k] = R() * 2 - 1; }
        var fp = phase / period;
        switch (P.wave) {
          case 0: s = fp < squareDuty ? 0.5 : -0.5; break;
          case 1: s = 1 - fp * 2; break;
          case 2: s = Math.sin(fp * 2 * Math.PI); break;
          case 3: s = noise[Math.floor(phase * 32 / period) & 31]; break;
          default: s = 1 - Math.abs(fp * 4 - 2); break; // triangle -1..1
        }
        var pp = fltp;
        fltw *= fltwD; if (fltw < 0) fltw = 0; if (fltw > 0.1) fltw = 0.1;
        if (P.lpf !== 1) { fltdp += (s - fltp) * fltw; fltdp -= fltdp * fltdmp; }
        else { fltp = s; fltdp = 0; }
        fltp += fltdp;
        fltphp += fltp - pp;
        fltphp -= fltphp * flthp;
        s = fltphp;
        phaser[ipp & 1023] = s;
        s += phaser[(ipp - iphase + 1024) & 1023];
        ipp = (ipp + 1) & 1023;
        ss += s * envVol;
      }
      var v = ss * gain;
      out[n] = v > 1 ? 1 : v < -1 ? -1 : v;
    }
    return { samples: n < total ? out.subarray(0, n) : out, pitch: pitch.subarray(0, Math.ceil(n / 256)), rate: RATE };
  }

  /* Presets (sfxr's "generate" buttons). Each takes a seed. */
  function maker(seed) {
    var R = rng(seed);
    return { R: R, frnd: function (x) { return R() * x; }, rnd: function (n) { return Math.floor(R() * (n + 1)); } };
  }
  var PRESETS = {
    pickup: function (seed) {
      var m = maker(seed), p = defaults();
      p.freq = 0.4 + m.frnd(0.5); p.attack = 0; p.sustain = m.frnd(0.1); p.decay = 0.1 + m.frnd(0.4); p.punch = 0.3 + m.frnd(0.3);
      if (m.rnd(1)) { p.arpSpeed = 0.5 + m.frnd(0.2); p.arpMod = 0.2 + m.frnd(0.4); }
      return p;
    },
    laser: function (seed) {
      var m = maker(seed), p = defaults();
      p.wave = m.rnd(2); if (p.wave === 2 && m.rnd(1)) p.wave = m.rnd(1);
      p.freq = 0.5 + m.frnd(0.5); p.freqLimit = p.freq - 0.2 - m.frnd(0.6); if (p.freqLimit < 0.2) p.freqLimit = 0.2; p.slide = -0.15 - m.frnd(0.2);
      if (m.rnd(2) === 0) { p.freq = 0.3 + m.frnd(0.6); p.freqLimit = m.frnd(0.1); p.slide = -0.35 - m.frnd(0.3); }
      if (m.rnd(1)) { p.duty = m.frnd(0.5); p.dutySweep = m.frnd(0.2); } else { p.duty = 0.4 + m.frnd(0.5); p.dutySweep = -m.frnd(0.7); }
      p.attack = 0; p.sustain = 0.1 + m.frnd(0.2); p.decay = m.frnd(0.4); if (m.rnd(1)) p.punch = m.frnd(0.3);
      if (m.rnd(2) === 0) { p.phaOffset = m.frnd(0.2); p.phaSweep = -m.frnd(0.2); }
      if (m.rnd(1)) p.hpf = m.frnd(0.3);
      return p;
    },
    explosion: function (seed) {
      var m = maker(seed), p = defaults();
      p.wave = 3;
      if (m.rnd(1)) { p.freq = 0.1 + m.frnd(0.4); p.slide = -0.1 + m.frnd(0.4); } else { p.freq = 0.2 + m.frnd(0.7); p.slide = -0.2 - m.frnd(0.2); }
      p.freq *= p.freq;
      if (m.rnd(4) === 0) p.slide = 0;
      if (m.rnd(2) === 0) p.repeat = 0.3 + m.frnd(0.5);
      p.attack = 0; p.sustain = 0.1 + m.frnd(0.3); p.decay = m.frnd(0.5);
      if (m.rnd(1) === 0) { p.phaOffset = -0.3 + m.frnd(0.9); p.phaSweep = -m.frnd(0.3); }
      p.punch = 0.2 + m.frnd(0.6);
      if (m.rnd(1)) { p.vibDepth = m.frnd(0.7); p.vibSpeed = m.frnd(0.6); }
      if (m.rnd(2) === 0) { p.arpSpeed = 0.6 + m.frnd(0.3); p.arpMod = 0.8 - m.frnd(1.6); }
      return clean(p);
    },
    powerup: function (seed) {
      var m = maker(seed), p = defaults();
      if (m.rnd(1)) p.wave = 1; else p.duty = m.frnd(0.6);
      if (m.rnd(1)) { p.freq = 0.2 + m.frnd(0.3); p.slide = 0.1 + m.frnd(0.4); p.repeat = 0.4 + m.frnd(0.4); }
      else { p.freq = 0.2 + m.frnd(0.3); p.slide = 0.05 + m.frnd(0.2); if (m.rnd(1)) { p.vibDepth = m.frnd(0.7); p.vibSpeed = m.frnd(0.6); } }
      p.attack = 0; p.sustain = m.frnd(0.4); p.decay = 0.1 + m.frnd(0.4);
      return p;
    },
    hit: function (seed) {
      var m = maker(seed), p = defaults();
      p.wave = m.rnd(2); if (p.wave === 2) p.wave = 3; if (p.wave === 0) p.duty = m.frnd(0.6);
      p.freq = 0.2 + m.frnd(0.6); p.slide = -0.3 - m.frnd(0.4); p.attack = 0; p.sustain = m.frnd(0.1); p.decay = 0.1 + m.frnd(0.2);
      if (m.rnd(1)) p.hpf = m.frnd(0.3);
      return p;
    },
    jump: function (seed) {
      var m = maker(seed), p = defaults();
      p.wave = 0; p.duty = m.frnd(0.6); p.freq = 0.3 + m.frnd(0.3); p.slide = 0.1 + m.frnd(0.2);
      p.attack = 0; p.sustain = 0.1 + m.frnd(0.3); p.decay = 0.1 + m.frnd(0.2);
      if (m.rnd(1)) p.hpf = m.frnd(0.3);
      if (m.rnd(1)) p.lpf = 1 - m.frnd(0.6);
      return p;
    },
    blip: function (seed) {
      var m = maker(seed), p = defaults();
      p.wave = m.rnd(1); if (p.wave === 0) p.duty = m.frnd(0.6);
      p.freq = 0.2 + m.frnd(0.4); p.attack = 0; p.sustain = 0.1 + m.frnd(0.1); p.decay = m.frnd(0.2); p.hpf = 0.1;
      return p;
    },
    random: function (seed) {
      // sfxr's random can come out (nearly) silent; try the next seeds until it is audible
      for (var t = 0; t < 12; t++) {
        var c = randomOnce(seed + t * 7919);
        if (stats(synth(c, { seed: 1, maxSeconds: 3 }).samples).peak > 0.02) return c;
      }
      return c;
    }
  };
  function randomOnce(seed) {
      var m = maker(seed), p = defaults(), f2 = function () { return m.frnd(2) - 1; };
      p.wave = m.rnd(4);
      p.freq = Math.pow(f2(), 2); if (m.rnd(1)) p.freq = Math.pow(f2(), 3) + 0.5;
      p.freqLimit = 0;
      p.slide = Math.pow(f2(), 5);
      if (p.freq > 0.7 && p.slide > 0.2) p.slide = -p.slide;
      if (p.freq < 0.2 && p.slide < -0.05) p.slide = -p.slide;
      p.dslide = Math.pow(f2(), 3);
      p.duty = f2(); p.dutySweep = Math.pow(f2(), 3);
      p.vibDepth = Math.pow(f2(), 3); p.vibSpeed = f2();
      p.attack = Math.pow(f2(), 3); p.sustain = Math.pow(f2(), 2); p.decay = f2(); p.punch = Math.pow(m.frnd(0.8), 2);
      if (p.attack + p.sustain + p.decay < 0.2) { p.sustain += 0.2 + m.frnd(0.3); p.decay += 0.2 + m.frnd(0.3); }
      p.lpfRes = f2(); p.lpf = 1 - Math.pow(m.frnd(1), 3); p.lpfSweep = Math.pow(f2(), 3);
      if (p.lpf < 0.1 && p.lpfSweep < -0.05) p.lpfSweep = -p.lpfSweep;
      p.hpf = Math.pow(m.frnd(1), 5); p.hpfSweep = Math.pow(f2(), 5);
      p.phaOffset = Math.pow(f2(), 3); p.phaSweep = Math.pow(f2(), 3);
      p.repeat = f2(); p.arpSpeed = f2(); p.arpMod = f2();
      var c = clean(p);
      if (c.sustain + c.decay < 0.15) { c.sustain = 0.25; c.decay = 0.3; } // never an empty sound
      return c;
  }
  var PRESET_LIST = [["pickup", "Pick up / coin"], ["laser", "Laser / shoot"], ["explosion", "Explosion"], ["powerup", "Power up"], ["hit", "Hit / hurt"], ["jump", "Jump"], ["blip", "Blip / select"], ["random", "Random"]];

  function mutate(params, seed, amount) {
    var m = maker(seed), p = clean(params), a = amount == null ? 0.05 : amount;
    PARAMS.forEach(function (d) {
      if (d[0] === "wave" || d[0] === "vol") return;
      if (m.rnd(1)) p[d[0]] += m.frnd(a * 2) - a;
    });
    return clean(p);
  }

  /* Share code: "1" + values x 1000 joined with "_" (wave as is), in PARAMS order. */
  function encode(params) {
    var p = clean(params);
    return "1" + KEYS.map(function (k) { return k === "wave" ? String(p.wave) : String(Math.round(p[k] * 1000)); }).join("_");
  }
  function decode(code) {
    if (!code || code.charAt(0) !== "1") return null;
    var parts = code.slice(1).split("_");
    if (parts.length !== KEYS.length) return null;
    var o = {};
    for (var i = 0; i < KEYS.length; i++) {
      var v = Number(parts[i]); if (!isFinite(v)) return null;
      o[KEYS[i]] = KEYS[i] === "wave" ? v : v / 1000;
    }
    return clean(o);
  }

  /* WAV: bits 8 or 16, rate 44100 or 22050 (22050 = average of two samples). */
  function wav(samples, bits, rate) {
    bits = bits === 8 ? 8 : 16; rate = rate === 22050 ? 22050 : 44100;
    var src = samples, n;
    if (rate === 22050) { n = Math.floor(samples.length / 2); src = new Float32Array(n); for (var i = 0; i < n; i++) src[i] = (samples[2 * i] + samples[2 * i + 1]) / 2; }
    n = src.length;
    var bps = bits / 8, dataLen = n * bps, buf = new ArrayBuffer(44 + dataLen), v = new DataView(buf);
    function str(o, s) { for (var j = 0; j < s.length; j++) v.setUint8(o + j, s.charCodeAt(j)); }
    str(0, "RIFF"); v.setUint32(4, 36 + dataLen, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * bps, true); v.setUint16(32, bps, true); v.setUint16(34, bits, true);
    str(36, "data"); v.setUint32(40, dataLen, true);
    for (var k = 0; k < n; k++) {
      var s = src[k] > 1 ? 1 : src[k] < -1 ? -1 : src[k];
      if (bits === 8) v.setUint8(44 + k, Math.round(s * 127 + 128));
      else v.setInt16(44 + k * 2, Math.round(s * 32767), true);
    }
    return new Uint8Array(buf);
  }

  function stats(samples) {
    var peak = 0, sum = 0, bad = 0;
    for (var i = 0; i < samples.length; i++) { var s = samples[i]; if (!isFinite(s)) { bad++; continue; } var a = Math.abs(s); if (a > peak) peak = a; sum += s * s; }
    return { peak: peak, rms: Math.sqrt(sum / Math.max(1, samples.length)), seconds: samples.length / RATE, bad: bad };
  }

  var api = { RATE: RATE, PARAMS: PARAMS, KEYS: KEYS, WAVES: WAVES, PRESETS: PRESETS, PRESET_LIST: PRESET_LIST, defaults: defaults, clean: clean, rng: rng, synth: synth, mutate: mutate, encode: encode, decode: decode, wav: wav, stats: stats };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MESSfx = api;
})(typeof self !== "undefined" ? self : this);

/* MES Sound Effect Maker: page UI on top of MESSfx (lib.js). */
(function () {
	"use strict";
	var X = window.MESSfx, $ = function (id) { return document.getElementById(id); };
	if (!X || !$("sx")) return;
	var KEY = "mes-sfx:v1", MINE = "mes-sfx:mine";
	var NAMES = {}; X.PRESET_LIST.forEach(function (p) { NAMES[p[0]] = p[1]; });
	var UNITS = { attack: "time", sustain: "time", decay: "time", freq: "hz", freqLimit: "hz" };
	var S = { p: X.defaults(), name: "New sound", seed: 1, auto: true, bits: 16, rate: 44100 };
	var hist = [], buf = null, ctx = null, src = null, playStart = 0, raf = 0, sliders = {};

	function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); if (o.p) S.p = X.clean(o.p); ["name", "seed", "auto", "bits", "rate"].forEach(function (k) { if (o[k] != null) S[k] = o[k]; }); } catch (e) { /* ignore */ } }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
	function mine() { try { var a = JSON.parse(localStorage.getItem(MINE) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
	function setMine(a) { try { localStorage.setItem(MINE, JSON.stringify(a)); } catch (e) { toast("Could not save: browser storage is full or off."); } }
	function toast(t) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.textContent = t; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, 2200); }

	/* ---------- sliders ---------- */
	function fmt(k, v) {
		if (UNITS[k] === "time") { var sec = v * v * 100000 / X.RATE; return (sec < 0.1 ? sec.toFixed(3) : sec.toFixed(2)) + " s"; }
		if (UNITS[k] === "hz") { var period = 100 / (v * v + 0.001); return Math.round(X.RATE * 8 / Math.max(8, period)) + " Hz"; }
		return (v > 0 && X.PARAMS[X.KEYS.indexOf(k)][3] ? "+" : "") + v.toFixed(2);
	}
	function buildSliders() {
		var groups = {}, order = [], host = $("sx-groups");
		X.PARAMS.forEach(function (d) { if (d[0] === "wave") return; if (!groups[d[2]]) { groups[d[2]] = []; order.push(d[2]); } groups[d[2]].push(d); });
		host.innerHTML = "";
		order.forEach(function (g) {
			var card = document.createElement("div"); card.className = "tu-card sx-g";
			card.innerHTML = "<h3 class='sx-gh'>" + g + "</h3>" + (g === "Envelope" ? "<canvas class='sx-env' id='sx-env' aria-hidden='true'></canvas>" : "");
			groups[g].forEach(function (d) {
				var k = d[0], row = document.createElement("div"); row.className = "sx-row";
				var id = "sx-r-" + k;
				row.innerHTML = "<label for='" + id + "'>" + d[1] + "</label><input type='range' id='" + id + "' min='" + (d[3] ? -1 : 0) + "' max='1' step='0.005'><output id='sx-o-" + k + "'></output>";
				var r = row.querySelector("input");
				r.addEventListener("pointerdown", pushHist);
				r.addEventListener("keydown", function (e) { if (/Arrow|Page|Home|End/.test(e.key)) pushHist(); });
				r.addEventListener("input", function () { S.p[k] = Number(r.value); paintOut(k); refresh(false); });
				r.addEventListener("change", function () { refresh(true); });
				r.addEventListener("dblclick", function () { pushHist(); S.p[k] = d[4]; paintAll(); refresh(true); });
				sliders[k] = r;
				card.appendChild(row);
			});
			host.appendChild(card);
		});
	}
	function paintOut(k) { var o = $("sx-o-" + k); if (o) o.textContent = fmt(k, S.p[k]); }
	function paintAll() {
		X.KEYS.forEach(function (k) { if (sliders[k]) { sliders[k].value = S.p[k]; paintOut(k); } });
		[].forEach.call($("sx-wave").children, function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.p.wave)); });
		[].forEach.call($("sx-bits").children, function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.bits)); });
		[].forEach.call($("sx-rate").children, function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.v) === S.rate)); });
		var duty = S.p.wave === 0; ["duty", "dutySweep"].forEach(function (k) { if (sliders[k]) sliders[k].closest(".sx-row").classList.toggle("is-off", !duty); });
		$("sx-auto").checked = !!S.auto;
		$("sx-name").textContent = S.name;
	}
	function pushHist() { hist.push(JSON.stringify(S.p)); if (hist.length > 60) hist.shift(); $("sx-undo").disabled = false; }
	function undo() { if (!hist.length) return; S.p = X.clean(JSON.parse(hist.pop())); $("sx-undo").disabled = !hist.length; paintAll(); refresh(true); }

	/* ---------- synth + picture ---------- */
	var dirtyT = 0;
	function refresh(play) {
		cancelAnimationFrame(dirtyT);
		dirtyT = requestAnimationFrame(function () {
			buf = X.synth(S.p, { seed: S.seed });
			drawWave(); drawEnv();
			var st = X.stats(buf.samples);
			$("sx-meta").textContent = st.seconds.toFixed(2) + " s · " + X.WAVES[S.p.wave] + " · peak " + Math.round(st.peak * 100) + "%";
			save();
			if (play && S.auto) playIt();
		});
	}
	function css(n, fb) { var v = getComputedStyle($("sx")).getPropertyValue(n).trim(); return v || fb; }
	function fitCanvas(cv) {
		var dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth || (cv.parentNode && cv.parentNode.clientWidth) || 600, ch = cv.clientHeight || 160;
		var w = Math.max(50, Math.round(cw * dpr)), h = Math.max(40, Math.round(ch * dpr));
		if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
		return dpr;
	}
	function drawWave(pos) {
		var cv = $("sx-cv"); if (!cv || !buf) return;
		var dpr = fitCanvas(cv), c = cv.getContext("2d"), W = cv.width, H = cv.height, s = buf.samples, n = s.length;
		c.fillStyle = css("--sx-stage", "#0f172a"); c.fillRect(0, 0, W, H);
		c.strokeStyle = css("--sx-grid", "#1f2a44"); c.lineWidth = 1;
		var secs = n / X.RATE, step = secs > 4 ? 1 : secs > 1.5 ? 0.5 : 0.1;
		c.fillStyle = css("--sx-gridt", "#7b8db0"); c.font = (11 * dpr) + "px system-ui,sans-serif";
		for (var t = step; t < secs; t += step) { var gx = t / secs * W; c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, H); c.stroke(); c.fillText(t.toFixed(step < 1 ? 1 : 0) + " s", gx + 3 * dpr, H - 5 * dpr); }
		c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
		// waveform: min / max per pixel column
		var mid = H / 2, amp = H * 0.46, grd = c.createLinearGradient(0, 0, 0, H);
		grd.addColorStop(0, css("--sx-w1", "#22d3ee")); grd.addColorStop(0.5, css("--sx-w2", "#a78bfa")); grd.addColorStop(1, css("--sx-w1", "#22d3ee"));
		c.fillStyle = grd;
		for (var x = 0; x < W; x++) {
			var a = Math.floor(x / W * n), b = Math.max(a + 1, Math.floor((x + 1) / W * n)), lo = 0, hi = 0;
			for (var i = a; i < b && i < n; i++) { var v = s[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
			var y0 = mid - hi * amp, y1 = mid - lo * amp;
			c.fillRect(x, y0, 1, Math.max(1, y1 - y0));
		}
		// pitch line (log scale 40 Hz .. 20 kHz)
		var p = buf.pitch;
		if (p.length > 1) {
			c.strokeStyle = css("--sx-pitch", "#fbbf24"); c.lineWidth = 2 * dpr; c.beginPath();
			var lo2 = Math.log(40), hi2 = Math.log(20000);
			for (var j = 0; j < p.length; j++) {
				var px = (j * 256) / n * W, f = Math.max(40, Math.min(20000, p[j] || 40)), py = H - (Math.log(f) - lo2) / (hi2 - lo2) * H;
				if (j === 0) c.moveTo(px, py); else c.lineTo(px, py);
			}
			c.stroke();
		}
		if (pos != null) { c.fillStyle = css("--sx-head", "#f43f5e"); c.fillRect(pos * W - dpr, 0, 2 * dpr, H); }
	}
	function drawEnv() {
		var cv = $("sx-env"); if (!cv) return;
		var dpr = fitCanvas(cv), c = cv.getContext("2d"), W = cv.width, H = cv.height, p = S.p;
		var a = p.attack * p.attack, su = p.sustain * p.sustain, d = p.decay * p.decay, tot = Math.max(0.0001, a + su + d), top = H * 0.18, base = H - 3 * dpr;
		var peak = 1 + 2 * p.punch, sc = (base - top) / 3;
		c.clearRect(0, 0, W, H);
		c.beginPath(); c.moveTo(0, base);
		c.lineTo(a / tot * W, base - sc); // attack to full
		c.lineTo(a / tot * W, base - sc * peak); // punch burst
		c.lineTo((a + su) / tot * W, base - sc);
		c.lineTo(W, base);
		c.closePath();
		c.fillStyle = css("--sx-envf", "rgba(124,58,237,0.18)"); c.fill();
		c.strokeStyle = css("--accent", "#7c3aed"); c.lineWidth = 2 * dpr; c.stroke();
	}

	/* ---------- playback ---------- */
	function audio() {
		if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
		if (ctx.state === "suspended") ctx.resume();
		return ctx;
	}
	function playIt() {
		var a = audio(); if (!a || !buf || !buf.samples.length) return;
		if (src) { try { src.stop(); } catch (e) { /* ignore */ } }
		var ab = a.createBuffer(1, buf.samples.length, X.RATE); ab.getChannelData(0).set(buf.samples);
		src = a.createBufferSource(); src.buffer = ab; src.connect(a.destination); src.start();
		playStart = a.currentTime;
		var dur = buf.samples.length / X.RATE, btn = $("sx-play"); btn.classList.add("is-on");
		src.onended = function () { btn.classList.remove("is-on"); };
		cancelAnimationFrame(raf);
		(function tick() { var f = (a.currentTime - playStart) / dur; if (f >= 1) { drawWave(); return; } drawWave(f); raf = requestAnimationFrame(tick); })();
	}

	/* ---------- presets ---------- */
	function preset(k) {
		pushHist();
		S.seed = (Math.random() * 1e9) | 0;
		if (k === "mutate") { S.p = X.mutate(S.p, S.seed); if (!/mutated/.test(S.name)) S.name = S.name + " (mutated)"; }
		else { S.p = X.PRESETS[k](S.seed); S.name = NAMES[k]; }
		paintAll(); refresh(true);
		if (!S.auto) playIt();
	}

	/* ---------- export ---------- */
	function fileName() { return (S.name || "sound").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() + ".wav"; }
	function wavBlob() { return new Blob([X.wav(buf.samples, S.bits, S.rate)], { type: "audio/wav" }); }
	function download() { var a = document.createElement("a"); a.href = URL.createObjectURL(wavBlob()); a.download = fileName(); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
	function toAudio() {
		if (!window.MESImg || !MESImg.handoffSend) { toast("Could not open the Audio Editor."); return; }
		MESImg.handoffSend("/audio", [{ blob: wavBlob(), name: fileName(), type: "audio/wav" }], function (url) { location.href = url; }).catch(function () { toast("Could not hand the sound over (browser storage is off)."); });
	}
	function shareUrl() { return location.origin + location.pathname + "?s=" + X.encode(S.p) + (S.name ? "&n=" + encodeURIComponent(S.name.slice(0, 40)) : ""); }
	function copy(t, msg) {
		var done = function () { toast(msg); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { fallback(); });
		else fallback();
		function fallback() { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) { prompt("Copy this link:", t); } ta.remove(); }
	}

	/* ---------- my sounds ---------- */
	function paintMine() {
		var list = mine(), ul = $("sx-mine");
		$("sx-mcount").textContent = list.length ? "(" + list.length + ")" : "none yet";
		ul.innerHTML = "";
		list.forEach(function (it, i) {
			var li = document.createElement("li"); li.className = "sx-mi";
			li.innerHTML = "<button type='button' class='sx-mplay' aria-label='Play'>▶</button><button type='button' class='sx-mname'></button><button type='button' class='sx-mdel' aria-label='Delete'>✕</button>";
			li.querySelector(".sx-mname").textContent = it.n;
			li.querySelector(".sx-mname").title = "Open this sound";
			li.querySelector(".sx-mplay").onclick = function () { var p = X.decode(it.c); if (!p) return; var keep = buf; buf = X.synth(p, { seed: it.s || 1 }); playIt(); buf = keep; };
			li.querySelector(".sx-mname").onclick = function () { var p = X.decode(it.c); if (!p) return; pushHist(); S.p = p; S.seed = it.s || 1; S.name = it.n; paintAll(); refresh(true); };
			li.querySelector(".sx-mdel").onclick = function () { var a = mine(); var gone = a.splice(i, 1)[0]; setMine(a); paintMine(); toast("Deleted " + gone.n); };
			ul.appendChild(li);
		});
	}
	function saveMine() {
		var n = ($("sx-sname").value || S.name || "Sound").trim().slice(0, 40), a = mine();
		a.unshift({ n: n, c: X.encode(S.p), s: S.seed, t: Date.now() });
		if (a.length > 200) a.length = 200;
		setMine(a); $("sx-sname").value = ""; S.name = n; paintAll(); paintMine(); toast("Saved " + n);
	}

	/* ---------- wiring ---------- */
	function seg(id, fn) { $(id).addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (b) fn(Number(b.dataset.v)); }); }
	function init() {
		load();
		var q = new URLSearchParams(location.search), code = q.get("s");
		if (code) { var p = X.decode(code); if (p) { S.p = p; S.seed = 1; S.name = (q.get("n") || "Shared sound").slice(0, 40); } else toast("That share link is not valid."); try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* ignore */ } }
		else if (!localStorage.getItem(KEY)) { S.seed = 12345; S.p = X.PRESETS.pickup(S.seed); S.name = NAMES.pickup; }
		buildSliders(); paintAll(); paintMine(); refresh(false);
		$("sx-pre").addEventListener("click", function (e) { var b = e.target.closest("button[data-p]"); if (b) preset(b.dataset.p); });
		$("sx-play").onclick = playIt;
		$("sx-cv").addEventListener("click", playIt);
		$("sx-auto").onchange = function () { S.auto = this.checked; save(); };
		seg("sx-wave", function (v) { pushHist(); S.p.wave = v; paintAll(); refresh(true); });
		seg("sx-bits", function (v) { S.bits = v; paintAll(); save(); });
		seg("sx-rate", function (v) { S.rate = v; paintAll(); save(); });
		$("sx-undo").onclick = undo;
		$("sx-reset").onclick = function () { pushHist(); S.p = X.defaults(); S.name = "New sound"; paintAll(); refresh(true); };
		$("sx-dl").onclick = download;
		$("sx-audio").onclick = toAudio;
		$("sx-link").onclick = function () { copy(shareUrl(), "Share link copied"); };
		$("sx-savebtn").onclick = saveMine;
		$("sx-sname").addEventListener("keydown", function (e) { if (e.key === "Enter") saveMine(); });
		document.addEventListener("keydown", function (e) {
			var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName) && !(t.tagName === "INPUT" && t.type === "range"));
			if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === " " || e.code === "Space") { e.preventDefault(); playIt(); }
			else if (e.key === "z" || e.key === "Z") undo();
		});
		window.addEventListener("resize", function () { drawWave(); drawEnv(); });
		window.addEventListener("load", function () { drawWave(); drawEnv(); });
		if (window.ResizeObserver) new ResizeObserver(function () { drawWave(); drawEnv(); }).observe($("sx-cv"));
		if (window.MESPanel) MESPanel.add($("sx-view"), { bar: $("sx-vbtns"), onChange: function () { setTimeout(function () { drawWave(); }, 40); } });
		else window.addEventListener("load", function () { if (window.MESPanel) MESPanel.add($("sx-view"), { bar: $("sx-vbtns"), onChange: function () { setTimeout(function () { drawWave(); }, 40); } }); });
		window.MESSfxDebug = { state: S, buf: function () { return buf; }, preset: preset, play: playIt, refresh: refresh };
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
