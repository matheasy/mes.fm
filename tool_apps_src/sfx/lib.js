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
