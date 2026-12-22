/* MES Optical Illusions: the page. lib.js = maths, data.js = words, draw.js = pictures. */
(function () {
  'use strict';
  var L = window.MESIllusion, DATA = window.OIData, D = window.OIDraw, HD = window.OIHandles, $ = function (i) { return document.getElementById('oi-' + i); };
  if (!$('cv')) return;
  var cv = $('cv'), g = cv.getContext('2d', { willReadFrequently: false }), ov = $('ov'), og = ov.getContext('2d'), stage = $('stage'), view = $('view');
  // colours of the controls on the picture are set here, so the dark theme's colour step cannot touch them
  [['play', 'rgba(17,22,30,.86)', '#fff'], ['cover', 'rgba(17,22,30,.93)', '#fff'], ['go', '#ffd23f', '#111']].forEach(function (x) { $(x[0]).style.background = x[1]; $(x[0]).style.color = x[2]; });
  $('cover').querySelectorAll('div,p,strong').forEach(function (e) { e.style.color = '#fff'; });
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var KEY = 'mes-optical-illusions:v1', SV = {}; try { SV = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(SV)); } catch (e) {} }
  var cur, S, playing = false, last = 0, raf = 0, seen = true, dirty = true, mode = 'look', tool = 'hand', anim = 0, Q = null, TR = null, pins = [], rule = null, okStrong = {};

  function defaults(it) { var o = {}; it.knobs.forEach(function (k) { o[k.k] = k.def; }); return o; }
  function state(it, k) { return { k: k || defaults(it), p: 0, t: 0, h: {}, q: null, cache: {}, W: 640, H: 480, hw: 320, hh: 240, px: 1 }; }
  function fit(s, w, h) { var z = Math.min(w / 640, h / 480); s.px = z; s.W = w / z; s.H = h / z; s.hw = s.W / 2; s.hh = s.H / 2; }
  function paint(c, ctx, s, id, w, h, dpr) {
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    fit(s, w, h); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.setTransform(s.px * dpr, 0, 0, s.px * dpr, c.width / 2, c.height / 2); ctx.save(); D[id](ctx, s); ctx.restore();
  }
  function draw() { dirty = false; var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; S.play = playing; paint(cv, g, S, cur.id, w, h, Math.min(2, window.devicePixelRatio || 1)); overlay(); }
  function kick() { dirty = true; if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    if (playing && seen && !document.hidden) { S.t += dt; if (cur.timed && S.t >= S.k[cur.timed] && !S.done) { S.done = true; playing = false; playBtn(); } dirty = true; }
    if (dirty) draw(); if (playing && seen) raf = requestAnimationFrame(tick); else last = 0;
  }
  function animP(to, ms) { cancelAnimationFrame(anim); var from = S.p, t0 = 0, s = S; if (calm.matches || document.hidden) { setP(to); return; } anim = requestAnimationFrame(function f(n) { if (s !== S) return; t0 = t0 || n; var u = Math.min(1, (n - t0) / (ms || 1700)); setP(from + (to - from) * u); if (u < 1) anim = requestAnimationFrame(f); }); }
  function setP(v) {
    S.p = L.clamp(v, 0, 1); $('p').value = Math.round(S.p * 1000); if (cur.timed && S.p > 0 && !S.after) { S.after = true; S.done = true; setPlay(false); }
    var on = S.p > 0.5; $('prove').textContent = on ? '↩ Show the illusion again' : '🔍 Prove it'; $('truth').hidden = !on || !!Q; if (on) truth(); kick();
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function truth() {
    var t = '<b>' + esc(cur.truth) + '</b> <span>' + esc(cur.proof) + '</span>', m = cur.measure; if (cur.id === 'scint' && S.count) t += ' <span>White dots on screen now: ' + S.count + '. Black: 0.</span>';
    if (m && S.k.match) t += ' <span>Your match made the ' + m.word + ' ' + Math.abs(S.k.match) + ' ' + (S.k.match < 0 ? 'shorter' : 'longer') + ' than the other one: that is ' + (Math.abs(S.k.match) / m.base * 100).toFixed(0) + '% of illusion' + (S.k.match > 0 ? ', and in the unusual direction' : '') + '.</span>'; if ($('truth').innerHTML !== t) $('truth').innerHTML = t;
  }
  function playBtn() { var b = $('play'); b.hidden = !cur.motion || !$('cover').hidden || (Q && cur.id !== 'snakes' && !cur.motion); b.textContent = playing ? '❚❚ Pause' : S.done ? '↺ Again' : '▶ Play'; }
  function setPlay(on) { if (on && S.done) { S.t = 0; S.done = false; S.after = false; if (S.p) { cancelAnimationFrame(anim); S.p = 0; $('p').value = 0; setP(0); } } playing = on; last = 0; playBtn(); kick(); }

  /* ---------- show one illusion ---------- */
  function show(id, o) {
    o = o || {}; cancelAnimationFrame(anim); cur = DATA.byId(id) || DATA.list[0]; S = state(cur, o.k); if (o.q != null) S.q = o.q; pins = []; rule = null; read();
    $('title').textContent = cur.t; $('look').textContent = cur.look; $('note').hidden = !cur.note; $('note').textContent = cur.note || ''; $('why').textContent = cur.why; $('deb').textContent = cur.debate; $('who').textContent = cur.who;
    $('src').innerHTML = 'Read more: ' + cur.src.map(function (s) { return '<a href="' + esc(s[1]) + '" target="_blank" rel="noopener">' + esc(s[0]) + '</a>'; }).join(' · ');
    $('steps').innerHTML = cur.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join(''); cv.setAttribute('aria-label', cur.t + '. ' + cur.look); $('vid').hidden = !(cur.motion && window.MediaRecorder && cv.captureStream);
    knobs(); var cover = cur.strong && !okStrong[cur.id]; $('cover').hidden = !cover; playing = !!(o.q ? cur.id === 'snakes' : cur.motion && !cover && !cur.startStill && !calm.matches); if (o.q != null && !(cur.id === 'snakes' && o.q)) playing = false; setP(0); playBtn();
    document.querySelectorAll('.oi-t').forEach(function (b) { b.setAttribute('aria-current', b.dataset.id === cur.id ? 'true' : 'false'); }); $('info').hidden = !!Q; $('knobs').hidden = !!Q; $('ask').hidden = !!Q; $('tools').hidden = !!Q; if (Q) $('title').textContent = 'Can your eyes be trusted?'; $('prev').hidden = $('next').hidden = mode !== 'look'; if (!Q && o.url !== false) url(); kick();
  }
  function url() { try { history.replaceState(null, '', location.pathname + (cur.id === DATA.list[0].id && L.query(cur.id, cur.knobs, S.k).indexOf('&') < 0 ? '' : L.query(cur.id, cur.knobs, S.k))); } catch (e) {} }
  function step(d) { var i = DATA.list.indexOf(cur); show(DATA.list[L.mod(i + d, DATA.list.length)].id); }
  function knobs() {
    var box = $('knobs'); box.innerHTML = ''; cur.knobs.forEach(function (k) {
      var d = document.createElement('div'), id = 'oi-k-' + k.k; d.className = 'oi-k'; d.dataset.k = k.k;
      if (k.opts) { d.innerHTML = '<span class="oi-kl">' + esc(k.l) + '</span><div class="tu-seg" role="group" aria-label="' + esc(k.l) + '">' + k.opts.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (S.k[k.k] === o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>'; d.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; S.k[k.k] = b.dataset.v; d.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); words(); changed(k); }); }
      else if (k.text) { d.innerHTML = '<label for="' + id + '">' + esc(k.l) + '</label><input class="tu-input" type="text" maxlength="12" id="' + id + '" autocomplete="off">'; var t = d.querySelector('input'); t.value = S.k[k.k]; t.addEventListener('input', function () { S.k[k.k] = L.cleanWord(t.value) || k.def; if (S.k.shape && S.k.shape !== 'word') { S.k.shape = 'word'; box.querySelectorAll('[data-k=shape] button').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.v === 'word'); }); } changed(k); }); }
      else if (k.bool) { d.innerHTML = '<label class="oi-ck"><input type="checkbox"' + (S.k[k.k] ? ' checked' : '') + '> ' + esc(k.l) + '</label>'; d.querySelector('input').addEventListener('change', function (e) { S.k[k.k] = e.target.checked ? 1 : 0; changed(k); }); }
      else { d.innerHTML = '<label for="' + id + '"><span>' + esc(k.l) + '</span><output></output></label><input type="range" id="' + id + '" min="' + k.min + '" max="' + k.max + '" step="' + k.step + '">'; var r = d.querySelector('input'), out = d.querySelector('output'), f = function () { out.textContent = (+r.value) + k.u; }; r.value = S.k[k.k]; f(); r.addEventListener('input', function () { S.k[k.k] = +r.value; f(); changed(k); }); r.addEventListener('dblclick', function () { r.value = k.def; S.k[k.k] = k.def; f(); changed(k); }); }
      box.appendChild(d);
    }); words();
  }
  function words() { var w = $('knobs').querySelector('[data-k=word]'); if (w) w.hidden = S.k.shape !== 'word'; }
  var ut; function changed(k) { if (k.k === cur.timed) S.done = S.done && S.t >= S.k[k.k]; if (S.p > 0.5) truth(); if (cur.id === 'duck') $('look').textContent = cur.look; clearTimeout(ut); ut = setTimeout(url, 400); kick(); }

  /* ---------- picture tools: drag, colour picker, ruler ---------- */
  function at(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / S.px, (e.clientY - r.top - r.height / 2) / S.px]; }
  function handle(p) { var f = HD[cur.id]; if (!f || tool !== 'hand') return null; var o = f(S), best = null, bd = f.any ? 1e9 : 60; Object.keys(o).forEach(function (n) { var q = o[n], oy = f.off || [0, 0], d = f.any ? 0 : Math.hypot((q[0] + oy[0] - p[0]) / (cur.id === 'jastrow' ? 2.4 : 1), q[1] + oy[1] - p[1]); if (d < bd) { bd = d; best = { n: n, q: q, rel: true }; } }); return best; }
  function pixel(p) { var d = cv.width / stage.clientWidth, x = Math.round((p[0] * S.px + stage.clientWidth / 2) * d), y = Math.round((p[1] * S.px + stage.clientHeight / 2) * d); var c = g.getImageData(L.clamp(x, 0, cv.width - 1), L.clamp(y, 0, cv.height - 1), 1, 1).data; return [c[0], c[1], c[2]]; }
  var drag = null;
  stage.addEventListener('touchstart', function (e) { if (e.target !== cv || !e.touches[0]) return; if (tool !== 'hand' || (handle(at(e.touches[0])) && !HD[cur.id].any)) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerdown', function (e) {
    var p = at(e); if (tool === 'pick') { if (pins.length === 2) pins = []; pins.push({ p: p, c: pixel(p) }); read(); overlay(); drag = { pick: 1 }; }
    else if (tool === 'rule') { rule = { a: p, b: p, old: rule && !rule.old ? rule : null }; if (rule.old) rule.old = { a: rule.old.a, b: rule.old.b }; drag = { rule: 1 }; }
    else { var h = handle(p); if (h) drag = { h: h, p: p, q: h.q.slice() }; } if (drag) { try { cv.setPointerCapture(e.pointerId); } catch (x) {} }
  });
  cv.addEventListener('pointermove', function (e) {
    var p = at(e); if (!drag) { cv.style.cursor = tool !== 'hand' ? 'crosshair' : handle(p) ? 'grab' : ''; return; }
    if (drag.pick) { pins[pins.length - 1] = { p: p, c: pixel(p) }; read(); overlay(); } else if (drag.rule) { rule.b = e.shiftKey ? (Math.abs(p[0] - rule.a[0]) > Math.abs(p[1] - rule.a[1]) ? [p[0], rule.a[1]] : [rule.a[0], p[1]]) : p; read(); overlay(); }
    else { S.h[drag.h.n] = [L.clamp(drag.q[0] + p[0] - drag.p[0], HD[cur.id].any ? -900 : -s0(), HD[cur.id].any ? 900 : s0()), L.clamp(drag.q[1] + p[1] - drag.p[1], HD[cur.id].any ? -200 : -S.hh, HD[cur.id].any ? 200 : S.hh)]; kick(); }
  });
  function s0() { return S.hw - 30; }
  ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { drag = null; }); });
  function overlay() {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = stage.clientWidth, h = stage.clientHeight; if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) { ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr); }
    og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, ov.width, ov.height); if (!pins.length && !rule) return; og.setTransform(S.px * dpr, 0, 0, S.px * dpr, ov.width / 2, ov.height / 2); var z = 1 / Math.max(0.5, S.px);
    pins.forEach(function (q, i) { D._.ring(og, q.p[0], q.p[1], 13 * z, '#fff', 5 * z); D._.ring(og, q.p[0], q.p[1], 13 * z, '#e0142d', 2.5 * z); D._.tag(og, '' + (i + 1), q.p[0] + 24 * z, q.p[1] - 20 * z, { size: 14 * z }); });
    [rule && rule.old, rule].forEach(function (r, i) { if (!r) return; D._.line(og, r.a[0], r.a[1], r.b[0], r.b[1], '#fff', 6 * z); D._.line(og, r.a[0], r.a[1], r.b[0], r.b[1], i ? '#e0142d' : '#1257d6', 3 * z); [r.a, r.b].forEach(function (p) { D._.disc(og, p[0], p[1], 5 * z, i ? '#e0142d' : '#1257d6'); }); var n = L.dist(r.a, r.b); if (n > 8) D._.tag(og, n.toFixed(0), (r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2 - 18 * z, { size: 15 * z, bg: i ? '#a50f22' : '#0d3f9c' }); });
  }
  function sw(q, i) { return '<span class="oi-sw"><canvas width="4" height="4" data-c="' + q.c.join() + '"></canvas>' + (i + 1) + ': ' + q.c.join(', ') + '</span>'; }
  function read() {
    var r = $('read'); if (tool === 'pick') { var t = pins.map(sw).join(''); if (pins.length === 2) { var a = pins[0].c, b = pins[1].c, m = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); t += '<b>' + (m === 0 ? '= Exactly the same colour' : m <= 2 ? '≈ The same to within ' + m + ' of 255' : '≠ Different: up to ' + m + ' of 255 apart') + '</b>'; } else t += pins.length ? '<span>Now click a second spot.</span>' : '<span>Click two spots in the picture to compare their real colours.</span>'; r.innerHTML = t; r.querySelectorAll('canvas').forEach(function (c) { var x = c.getContext('2d'); x.fillStyle = 'rgb(' + c.dataset.c + ')'; x.fillRect(0, 0, 4, 4); }); }
    else if (tool === 'rule') { if (!rule) r.innerHTML = '<span>Drag across the picture to measure. The last two lengths stay, so you can compare them. Hold Shift for a level or upright line.</span>'; else { var n = L.dist(rule.a, rule.b), o = rule.old && L.dist(rule.old.a, rule.old.b); r.innerHTML = '<b>Red: ' + n.toFixed(0) + '</b>' + (o ? '<span>Blue: ' + o.toFixed(0) + '</span><span>' + (Math.abs(n - o) <= Math.max(3, o * 0.015) ? 'Equal, as well as a hand can measure.' : 'Difference: ' + Math.abs(n - o).toFixed(0)) + '</span>' : ''); } } r.hidden = tool === 'hand';
  }
  function setTool(t) { tool = t; document.querySelectorAll('#oi-tool button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.t === t); }); pins = []; rule = null; if (t === 'pick' && playing) setPlay(false); read(); overlay(); }
  $('tool').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setTool(b.dataset.t); });

  /* ---------- save & share ---------- */
  function toast(t) { var e = document.createElement('div'); e.className = 'tu-toast tu-toast--show'; e.textContent = t; (document.fullscreenElement || document.body).appendChild(e); setTimeout(function () { e.remove(); }, 2600); }
  function down(blob, name) { if (window.MESAppSave) return window.MESAppSave(blob, name); var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); }
  function still() { var c = document.createElement('canvas'), w = 1600, h = Math.round(1600 * L.clamp(stage.clientHeight / stage.clientWidth, 0.5, 1.2)), s = Object.assign({}, S, { clean: true, cache: {} }), x; c.width = w; c.height = h + 54; var t = document.createElement('canvas'); paint(t, t.getContext('2d'), s, cur.id, 800, h / 2, 2); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h + 54); x.drawImage(t, 0, 0); D._.text(x, cur.t, 20, h + 28, 26, '#222', 'left'); D._.text(x, 'mes.fm/optical-illusions', w - 20, h + 28, 24, '#444', 'right', 400); return c; }
  $('png').addEventListener('click', function () { still().toBlob(function (b) { down(b, 'mes-illusion-' + cur.id + '.png'); toast('Picture saved'); }); });
  var rec = null; $('vid').addEventListener('click', function () {
    if (rec) { rec.stop(); return; } var secs = 8, type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0]; if (!type) { toast('This browser cannot record the picture'); return; }
    if (cur.strong) okStrong[cur.id] = 1; $('cover').hidden = true; setPlay(true); var st = cv.captureStream(30), parts = [], id = cur.id, t0 = Date.now(); rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 14e6 }); rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); }; var iv = setInterval(function () { var l = Math.ceil(secs - (Date.now() - t0) / 1000); $('vid').textContent = '⏹ ' + Math.max(0, l) + ' s'; if (l <= 0 || cur.id !== id) { clearInterval(iv); if (rec && rec.state !== 'inactive') rec.stop(); } }, 200);
    rec.onstop = function () { clearInterval(iv); rec = null; $('vid').textContent = '⏺ Video'; st.getTracks().forEach(function (t) { t.stop(); }); if (parts.length) { down(new Blob(parts, { type: type.split(';')[0] }), 'mes-illusion-' + id + (/mp4/.test(type) ? '.mp4' : '.webm')); toast('Video saved. Try pausing it!'); } }; rec.start(500);
  });
  function share(link, text) { if (navigator.share && matchMedia('(pointer:coarse)').matches) { navigator.share({ title: 'Optical illusion', text: text, url: link }).catch(function () {}); return; } var ok = function () { toast('Link copied'); }; if (navigator.clipboard) navigator.clipboard.writeText(link).then(ok, function () { prompt('Copy this link:', link); }); else prompt('Copy this link:', link); }
  var BASE = 'https://mes.fm/optical-illusions'; $('link').addEventListener('click', function () { share(BASE + L.query(cur.id, cur.knobs, S.k), cur.look); });
  $('reset').addEventListener('click', function () { show(cur.id); });

  /* ---------- guided walk ---------- */
  function setMode(m, o) {
    mode = m; Q = null; TR = null; document.querySelectorAll('#oi-mode button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.m === m); }); $('run').hidden = m === 'look'; $('gal').hidden = m === 'quiz'; setTool('hand');
    if (m === 'tour') { TR = { i: 0, b: 0 }; tour(); } else if (m === 'quiz') { Q = { seed: (o && o.seed) || Math.floor(Math.random() * 1e6), i: 0, right: 0, log: [] }; Q.list = L.quiz(Q.seed, 10); ask(); } else show(o && o.id || cur.id);
  }
  function dots(n, i) { var t = ''; for (var j = 0; j < n; j++) t += '<i' + (j <= i ? ' class="on"' : '') + '></i>'; return '<div class="oi-dots" aria-hidden="true">' + t + '</div>'; }
  function tour() {
    var T = DATA.tour, x = T[TR.i], r = $('run'), it; if (TR.b === 0) show(x[0], { url: false }); it = cur; $('info').hidden = TR.b < 2; $('ask').hidden = true; $('tools').hidden = $('knobs').hidden = TR.b < 1;
    r.innerHTML = dots(T.length, TR.i) + '<h3>Stop ' + (TR.i + 1) + ' of ' + T.length + ': ' + esc(x[1]) + '</h3><p>' + esc([it.look, it.truth + ' ' + it.proof, it.why][TR.b]) + '</p><div class="tu-row"><button type="button" class="tu-btn tu-btn--ghost" data-a="back">‹ Back</button><button type="button" class="tu-btn tu-btn--primary" data-a="next">' + ['🔍 Show me the truth', '🧠 Why?', TR.i === T.length - 1 ? 'Now test me ›' : 'Next stop ›'][TR.b] + '</button>' + (TR.b ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="again">↺ See it again</button>' : '') + '</div>'; r.querySelector('[data-a=back]').disabled = !TR.i && !TR.b;
  }
  /* ---------- quiz ---------- */
  function ask() {
    var q = Q.list[Q.i], r = $('run'); show(q.id, { q: q.d, url: false }); if (q.id === 'poggendorff') S.k.width = 170; kick();
    r.innerHTML = dots(Q.list.length, Q.i) + '<h3>' + (Q.i + 1) + ' of ' + Q.list.length + ': ' + esc(q.ask) + '</h3><p>Only look. No ruler! Sometimes there really is a difference.</p><div class="tu-row" id="oi-ans">' + q.opts.map(function (o, i) { return '<button type="button" class="tu-btn" data-n="' + i + '">' + esc(o) + '</button>'; }).join('') + '</div>';
  }
  function answer(n) {
    var q = Q.list[Q.i]; if (q.done) return; q.done = 1; var ok = n === q.ans; if (ok) Q.right++; Q.log.push(ok ? 1 : 0); document.querySelectorAll('#oi-ans button').forEach(function (b, i) { b.disabled = true; if (i === q.ans) b.classList.add('is-right'); else if (i === n) b.classList.add('is-wrong'); });
    animP(1, 1500); var d = document.createElement('div'); d.innerHTML = '<p><b>' + (ok ? 'Right!' : n === q.trap ? 'Fooled, like most people.' : 'Not this time.') + '</b> The answer is: ' + esc(q.opts[q.ans]) + '.</p><button type="button" class="tu-btn tu-btn--primary" data-a="q">' + (Q.i + 1 < Q.list.length ? 'Next question ›' : 'See my result ›') + '</button>'; $('run').appendChild(d); d.querySelector('button').focus({ preventScroll: true });
  }
  function result() {
    var n = Q.list.length, v = L.verdict(Q.right, n), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1200; c.height = 630; card(x, Q.right, n, v); if (!SV.best || Q.right > SV.best) { SV.best = Q.right; save(); }
    var r = $('run'); r.innerHTML = '<h3>' + Q.right + ' of ' + n + ': ' + esc(v[0]) + '</h3><p>' + esc(v[1]) + ' Your best so far: ' + SV.best + '.</p>'; c.className = 'oi-res'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Result: ' + Q.right + ' of ' + n); r.appendChild(c); var d = document.createElement('div'); d.className = 'tu-row'; d.innerHTML = '<button type="button" class="tu-btn tu-btn--primary" data-a="same">🔗 Challenge a friend (same questions)</button><button type="button" class="tu-btn" data-a="card">⬇ Save the card</button><button type="button" class="tu-btn tu-btn--ghost" data-a="new">↺ New questions</button><button type="button" class="tu-btn tu-btn--ghost" data-a="out">Explore the illusions</button>'; r.appendChild(d); Q.card = c;
  }
  function card(x, a, n, v) {
    x.fillStyle = '#141b26'; x.fillRect(0, 0, 1200, 630); x.save(); x.translate(900, 315); for (var r = 420; r > 20; r *= 0.84) { for (var i = 0; i < 24; i++) { x.beginPath(); x.arc(0, 0, r, i * Math.PI / 12, (i + 1) * Math.PI / 12); x.arc(0, 0, r * 0.84, (i + 1) * Math.PI / 12, i * Math.PI / 12, true); x.fillStyle = (i + Math.round(Math.log(r) / Math.log(0.84))) % 2 ? '#2b5fc7' : '#ffd23f'; x.fill(); } } x.restore(); var gr = x.createLinearGradient(380, 0, 900, 0); gr.addColorStop(0, '#141b26'); gr.addColorStop(1, 'rgba(20,27,38,0)'); x.fillStyle = gr; x.fillRect(0, 0, 900, 630);
    D._.text(x, 'Can your eyes be trusted?', 60, 90, 40, '#c9d6ea', 'left'); D._.text(x, a + ' / ' + n, 56, 260, 190, '#fff', 'left', 900); D._.text(x, v[0], 60, 410, 56, '#ffd23f', 'left', 800); D._.text(x, 'Try the same questions:', 60, 510, 30, '#c9d6ea', 'left', 500); D._.text(x, 'mes.fm/optical-illusions', 60, 556, 34, '#fff', 'left');
  }
  $('run').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; if (b.dataset.n != null) return answer(+b.dataset.n); var a = b.dataset.a, T = DATA.tour;
    if (a === 'q') { Q.i++; if (Q.i < Q.list.length) ask(); else result(); } else if (a === 'new') setMode('quiz'); else if (a === 'out') setMode('look'); else if (a === 'card') Q.card.toBlob(function (x) { down(x, 'mes-illusion-quiz.png'); }); else if (a === 'same') share(BASE + '?quiz=' + Q.seed, 'I got ' + Q.right + ' of ' + Q.list.length + '. Can your eyes be trusted?');
    else if (a === 'again') { if (TR.b === 1) { TR.b = 0; tour(); } else { S.p = 0; setP(0); setTimeout(function () { animP(1); }, 900); } }
    else if (a === 'back') { if (TR.b > 0) { TR.b--; if (TR.b === 0) tour(); else tour(); } else { TR.i--; TR.b = 0; tour(); } }
    else if (a === 'next') { TR.b++; if (TR.b === 1) { if (cur.strong) $('cover').hidden = true; animP(1); tour(); } else if (TR.b === 2) tour(); else { TR.b = 0; TR.i++; if (TR.i >= T.length) setMode('quiz'); else tour(); } }
  });

  /* ---------- gallery ---------- */
  var cat = ''; function gallery() {
    var gr = $('grid'); gr.innerHTML = ''; DATA.list.forEach(function (it) { var b = document.createElement('button'); b.type = 'button'; b.className = 'oi-t'; b.dataset.id = it.id; b.innerHTML = '<canvas width="320" height="200" aria-hidden="true"></canvas><span></span>'; b.querySelector('span').textContent = it.t; b.addEventListener('click', function () { if (mode !== 'look') setMode('look', { id: it.id }); else show(it.id); view.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' }); }); gr.appendChild(b); });
    var ch = $('chips'); ch.innerHTML = [['', 'All']].concat(DATA.cats).map(function (c) { var n = c[0] ? DATA.list.filter(function (x) { return x.cat === c[0]; }).length : DATA.list.length; return '<button type="button" class="tu-chip" data-c="' + c[0] + '" aria-pressed="' + (c[0] === '') + '">' + esc(c[1]) + ' (' + n + ')</button>'; }).join(''); ch.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; cat = b.dataset.c; ch.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); filter(); }); $('q').addEventListener('input', filter);
    var i = 0; (function next() { var it = DATA.list[i++]; if (!it) return; try { var s = state(it); s.thumb = true; s.t = { tusi: 0.5, feet: 3, dynebb: 2.2, stairs: 3.4, walker: 0.34, breathing: 0.4, barber: 0, globe: 1 }[it.id] || 0; s.p = it.id === 'vanish' ? 0.8 : it.id === 'stereo' ? 0.55 : 0; var c = gr.children[i - 1].querySelector('canvas'); paint(c, c.getContext('2d'), s, it.id, 320, 200, 1); } catch (e) { if (window.console) console.error('thumb ' + it.id, e); } setTimeout(next, 12); })();
  }
  function filter() { var w = $('q').value.toLowerCase().split(/\s+/).filter(Boolean), n = 0; DATA.list.forEach(function (it, i) { var h = (it.t + ' ' + it.look + ' ' + it.who + ' ' + it.why + ' ' + DATA.cats.filter(function (c) { return c[0] === it.cat; })[0][1]).toLowerCase().replace(/colour/g, 'colour color'), ok = (!cat || it.cat === cat) && w.every(function (x) { return h.indexOf(x) >= 0; }); $('grid').children[i].hidden = !ok; if (ok) n++; }); $('none').hidden = n > 0; }

  /* ---------- wiring ---------- */
  $('prev').addEventListener('click', function () { step(-1); }); $('next').addEventListener('click', function () { step(1); }); $('rand').addEventListener('click', function () { var o = DATA.list.filter(function (x) { return x !== cur; }), id = o[Math.floor(Math.random() * o.length)].id; if (mode !== 'look') setMode('look', { id: id }); else show(id); });
  $('mode').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
  $('prove').addEventListener('click', function () { if (cur.strong && !okStrong[cur.id]) { $('cover').hidden = true; } animP(S.p > 0.5 ? 0 : 1, S.p > 0.5 ? 700 : 1700); playBtn(); }); $('p').addEventListener('input', function () { cancelAnimationFrame(anim); $('cover').hidden = true; setP(this.value / 1000); playBtn(); });
  $('play').addEventListener('click', function () { setPlay(!playing); }); $('go').addEventListener('click', function () { okStrong[cur.id] = 1; $('cover').hidden = true; setPlay(true); });
  stage.addEventListener('keydown', function (e) { if (e.target !== stage || e.ctrlKey || e.metaKey || e.altKey) return; var k = e.key; if (k === ' ' && cur.motion && $('cover').hidden) { e.preventDefault(); setPlay(!playing); } else if (mode === 'look' && k === 'ArrowRight') { e.preventDefault(); step(1); } else if (mode === 'look' && k === 'ArrowLeft') { e.preventDefault(); step(-1); } else if (k === 'p' || k === 'P') { if (!Q) $('prove').click(); } });
  if (window.ResizeObserver) new ResizeObserver(kick).observe(stage); window.addEventListener('resize', kick); document.addEventListener('visibilitychange', kick);
  if (window.IntersectionObserver) new IntersectionObserver(function (x) { seen = x[x.length - 1].isIntersecting; kick(); }).observe(stage);
  if (window.MESPanel) MESPanel.add(view, { bar: $('bar'), stage: stage, title: 'Illusion', onChange: kick }); else window.addEventListener('load', function () { if (window.MESPanel) MESPanel.add(view, { bar: $('bar'), stage: stage, title: 'Illusion', onChange: kick }); });

  gallery(); var P = new URLSearchParams(location.search), first = DATA.byId(P.get('i')) || DATA.list[0]; show(first.id, { k: L.readKnobs(first.knobs, function (n) { return P.get(n); }), url: false }); if (P.get('quiz')) setMode('quiz', { seed: Math.abs(parseInt(P.get('quiz'), 10)) || 1 }); else if (P.get('walk')) setMode('tour');
  // for testing (animation frames do not run in a hidden window)
  window.MESIllusionDebug = { show: show, mode: setMode, state: function () { return S; }, cur: function () { return cur; }, setP: setP, draw: draw, at: function (t) { S.t = t; draw(); }, pixel: pixel, playing: function () { return playing; }, thumbs: gallery, quiz: function () { return Q; }, answer: answer };
})();
