/* mes.fm/hf32-simulator: the page around lib.js (MESHF32) */
(function () {
  'use strict';
  var H = window.MESHF32, root = document.getElementById('hf'); if (!H || !root) return;
  var $ = function (id) { return document.getElementById('hf-' + id); }, KEY = 'mes-hf32:v1';
  var DEF = { supply: H.SNAP.supply, pxs: H.SNAP.pxs, dpf: H.SNAP.dpf, feed: H.SNAP.feed, worst: H.SNAP.worst, pxp: H.SNAP.pxp, tab: 'me', dir: 'out',
    out: 5, inn: 10, start: 10, stop: 15, cut: 30, own: 400000, lin: 0, lout: 0, have: 120, amt: 120, stake: 0, mkt: -20, fee: 5,
    lease: 0, xst: 0, join: 100, drift: 0, impact: 0, xw: 104, old: 0, win: 10, wle: 0, shift: 0, lagto: 2029, ramp: 0, post: 20 };
  var CHK = { stake: 1, xst: 1, old: 1 }, st = Object.assign({}, DEF);
  function load(o) { Object.keys(DEF).forEach(function (k) { if (o && o[k] !== undefined) { if (typeof DEF[k] === 'number') { var v = Number(o[k]); if (isFinite(v) && v >= (k === 'drift' || k === 'mkt' || k === 'shift' ? -99 : 0)) st[k] = v; } else if (/^[a-z]{2,5}$/.test(o[k])) st[k] = o[k]; } }); }
  try { load(JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
  if (location.hash.length > 3) { var ho = {}; location.hash.slice(1).split('&').forEach(function (p) { var q = p.split('='); ho[q[0]] = q[1]; }); st = Object.assign({}, DEF); load(ho); }
  function C() { return { supply: Math.max(1, st.supply), pxs: st.pxs, dpf: st.dpf, feed: Math.max(0.01, st.feed), worst: Math.max(st.worst, st.feed), pxp: st.pxp }; }
  function R() { return { out: st.out, inn: st.inn, start: Math.min(st.start, st.stop), stop: st.stop, cut: st.cut }; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f0(x) { return !isFinite(x) ? '∞' : (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100).toLocaleString('en-US'); }
  function big(x) { var a = Math.abs(x); return a >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (x / 1e6).toFixed(a >= 1e8 ? 1 : 2) + 'M' : a >= 1e4 ? Math.round(x / 1e3) + 'k' : f0(x); }
  function pc(x) { return x.toFixed(1) + '%'; }
  function usd(x) { return '$' + (x >= 1 ? x.toFixed(2) : x >= 0.01 ? x.toFixed(3) : x > 0 ? String(+x.toPrecision(3)) : '0'); }
  function wk(n) { return !isFinite(n) ? 'never' : n === 1 ? '1 week' : f0(n) + ' weeks' + (n >= 104 ? ' (' + (n / 52).toFixed(1) + ' years)' : ''); }

  /* ---- sliders: a range and a box that take the same number ---- */
  var SL = {};
  function slider(box, o) {
    var d = document.createElement('div'); d.className = 'hf-sl'; d.dataset.k = o.k;
    d.innerHTML = '<div class="hf-sl__t"><label for="hf-r-' + o.k + '">' + o.label + '</label><input type="text" inputmode="decimal" data-no-step aria-label="' + esc(o.label.replace(/<[^>]+>/g, '')) + ', exact number"></div><input type="range" id="hf-r-' + o.k + '" min="0" max="1000" step="1"><div class="hf-sl__u"></div>';
    var t = d.querySelector('input[type=text]'), r = d.querySelector('input[type=range]'), u = d.querySelector('.hf-sl__u'); box.appendChild(d);
    var toPos = function (v) { v = Math.min(o.max, Math.max(o.min, v)); if (!o.log) return 1000 * (v - o.min) / (o.max - o.min); var lo = Math.max(o.min, o.log); return v <= lo && o.min < lo ? 0 : 1000 * Math.log(v / lo) / Math.log(o.max / lo); };
    var toVal = function (p) { var v; if (!o.log) v = o.min + (o.max - o.min) * p / 1000; else { var lo = Math.max(o.min, o.log); v = p <= 0 ? o.min : lo * Math.pow(o.max / lo, p / 1000); var m = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))) - 2); return Math.round(v / m) * m; } return Math.round(v / o.step) * o.step; };
    r.addEventListener('input', function () { st[o.k] = +toVal(+r.value).toFixed(4); if (o.on) o.on(); draw(); });
    t.addEventListener('input', function () { var s = t.value.replace(/[,\s%$]/g, ''), m = /^(-?[\d.]+)([kKmM]?)$/.exec(s); if (!m || !isFinite(+m[1])) return; var v = +m[1] * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : 1); st[o.k] = Math.max(o.min, o.hard ? Math.min(o.max, v) : v); if (o.on) o.on(); draw(); });
    t.addEventListener('blur', function () { paint(true); });
    function paint(force) { if (force || document.activeElement !== t) t.value = st[o.k].toLocaleString('en-US', { maximumFractionDigits: 2 }); if (document.activeElement !== r || force) r.value = toPos(st[o.k]); u.innerHTML = o.sub ? o.sub() : ''; r.setAttribute('aria-valuetext', t.value); }
    SL[o.k] = paint;
  }
  function check(box, k, label) { var l = document.createElement('label'); l.className = 'hf-chk'; l.innerHTML = '<input type="checkbox"><span>' + label + '</span>'; var i = l.firstChild; i.addEventListener('change', function () { st[k] = i.checked ? 1 : 0; draw(); }); box.appendChild(l); SL[k] = function () { i.checked = !!st[k]; }; }

  /* ---- charts (SVG, drawn at the box's real width) ---- */
  var W = function (el) { return Math.max(260, el.clientWidth || 600); };
  function ticks(lo, hi, n) { var s = (hi - lo) / (n || 4); if (!(s > 0)) return [lo]; var m = Math.pow(10, Math.floor(Math.log10(s))), q = s / m, k = (q > 5 ? 10 : q > 2 ? 5 : q > 1 ? 2 : 1) * m, o = []; for (var v = Math.ceil(lo / k) * k; v <= hi + k * 1e-6; v += k) o.push(v); return o; }
  function tip(el, svg, find) {
    var t = el.querySelector('.hf-tip'); if (!t) { t = document.createElement('div'); t.className = 'hf-tip'; t.hidden = true; el.appendChild(t); }
    var hide = function () { t.hidden = true; var x = svg.querySelector('.x'); if (x) x.setAttribute('visibility', 'hidden'); };
    var show = function (e) { var b = svg.getBoundingClientRect(), r = find(e.clientX - b.left, e.clientY - b.top); if (!r) return hide(); t.innerHTML = r.html; t.hidden = false; var x = svg.querySelector('.x'); if (x) { x.setAttribute('x1', r.x); x.setAttribute('x2', r.x); x.setAttribute('visibility', 'visible'); } var w = t.offsetWidth; t.style.left = Math.max(0, Math.min(el.clientWidth - w, r.x + 12 + w > el.clientWidth ? r.x - w - 12 : r.x + 12)) + 'px'; t.style.top = '8px'; };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', hide);
  }
  /* o: {xs, series:[{name, ys, c, step, dots}], yf, xf, refs:[{y,t}], log, h, ymin, ymax, bars, xt:[ticks], alt} */
  function chart(el, o) {
    if (!el.clientWidth) return;
    var w = W(el), h = o.h || 230, L = 58, Rr = 14, T = 16, B = 26, n = o.xs.length, all = [];
    o.series.forEach(function (s) { s.ys.forEach(function (y) { if (y !== null && isFinite(y)) all.push(y); }); }); (o.refs || []).forEach(function (r) { all.push(r.y); });
    var lo = o.ymin !== undefined ? o.ymin : Math.min.apply(null, all), hi = o.ymax !== undefined ? o.ymax : Math.max.apply(null, all); if (hi <= lo) hi = lo + (Math.abs(lo) || 1); if (!o.log && o.ymax === undefined) hi += (hi - lo) * 0.08;
    var x0 = o.xs[0], x1 = o.xs[n - 1], bw = (w - L - Rr) / n, X = o.bars ? function (v, i) { return L + bw * (i + 0.5); } : function (v) { return L + (w - L - Rr) * (v - x0) / ((x1 - x0) || 1); };
    var Y = o.log ? function (v) { return T + (h - T - B) * (1 - Math.log(v / lo) / Math.log(hi / lo)); } : function (v) { return T + (h - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" height="' + h + '" role="img" aria-label="' + esc(o.alt) + '">';
    if (o.shade) s += '<rect x="' + X(o.shade[0]) + '" y="' + T + '" width="' + (X(o.shade[1]) - X(o.shade[0])) + '" height="' + (h - T - B) + '" fill="var(--track)"/>';
    (o.yt || ticks(lo, hi, 4)).forEach(function (v) { s += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--grid)"/><text x="' + (L - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + o.yf(v) + '</text>'; });
    var lastx = -99; (o.xt || ticks(x0, x1, w < 500 ? 4 : 8)).forEach(function (v) { var i = o.bars ? o.xs.indexOf(v) : 0; if (i < 0) return; var x = X(v, i); if (x - lastx < 46) return; lastx = x; s += '<text x="' + x + '" y="' + (h - 7) + '" text-anchor="' + (x > w - 40 && !o.bars ? 'end' : 'middle') + '">' + (o.xf ? o.xf(v) : v) + '</text>'; });
    o.series.forEach(function (q) {
      if (o.bars) { var g = Math.max(1, Math.min(34, bw - 2)); q.ys.forEach(function (y, i) { if (!(y > 0)) return; var t = Y(y), b = Y(lo), r = Math.min(4, g / 2, b - t); s += '<path fill="' + q.c + '" d="M' + (X(0, i) - g / 2) + ' ' + b + 'V' + (t + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (g - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + b + 'z"/>'; if (o.lab) s += '<text class="k" text-anchor="middle" x="' + X(0, i) + '" y="' + (t - 5) + '">' + o.yf(y) + '</text>'; }); return; }
      if (q.dots) { q.ys.forEach(function (y, i) { if (y !== null) s += (q.sq ? '<rect x="' + (X(o.xs[i]) - 5) + '" y="' + (Y(y) - 5) + '" width="10" height="10" rx="2"' : '<circle cx="' + X(o.xs[i]) + '" cy="' + Y(y) + '" r="5"') + ' fill="' + q.c + '" stroke="var(--card)" stroke-width="2"/>'; }); return; }
      var d = '', py; q.ys.forEach(function (y, i) { if (y === null) return; var a = X(o.xs[i]).toFixed(1), b = Y(y).toFixed(1); d += d ? (q.step ? 'L' + a + ' ' + py : '') + 'L' + a + ' ' + b : 'M' + a + ' ' + b; py = b; }); s += '<path d="' + d + '" fill="none" stroke="' + q.c + '" stroke-width="2" stroke-linejoin="round"/>';
    });
    (o.refs || []).forEach(function (r) { s += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + Y(r.y) + '" y2="' + Y(r.y) + '" stroke="var(--ink2)" stroke-dasharray="5 4"/><text x="' + (w - Rr) + '" y="' + (Y(r.y) - 5) + '" text-anchor="end">' + r.t + '</text>'; });
    s += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + (h - B) + '" y2="' + (h - B) + '" stroke="var(--axis)"/><line class="x" y1="' + T + '" y2="' + (h - B) + '" stroke="var(--axis)" visibility="hidden"/></svg>';
    el.innerHTML = (o.series.length > 1 ? '<div class="hf-key">' + o.series.map(function (q) { return '<span><i style="background:' + q.c + '"></i>' + q.name + '</span>'; }).join('') + '</div>' : '') + s;
    tip(el, el.querySelector('svg'), function (mx) {
      if (mx < L - 6 || mx > w) return null; var best = 0, bd = 1e9; o.xs.forEach(function (v, i) { var dd = Math.abs(X(v, i) - mx); if (dd < bd) { bd = dd; best = i; } });
      return { x: X(o.xs[best], best), html: '<b>' + (o.tt || o.xf || String)(o.xs[best]) + '</b><br>' + o.series.filter(function (q) { return q.ys[best] !== null; }).map(function (q) { return (o.series.length > 1 ? q.name + ': ' : '') + (o.tf || o.yf)(q.ys[best]); }).join('<br>') };
    });
  }
  function bars(rows, max) { return rows.map(function (r) { return '<div class="hf-bar"><span>' + r.n + '</span><div class="hf-bar__t"><div class="hf-bar__f" style="width:' + Math.max(0, Math.min(100, 100 * r.v / (max || 1))) + '%;background:' + (r.c || 'var(--c1)') + '"></div></div><span class="hf-bar__v">' + r.t + '</span></div>'; }).join(''); }
  function donut(el, parts, mid, sub) {
    var tot = parts.reduce(function (s, p) { return s + p.v; }, 0) || 1, a = 0, r = 40, c = 2 * Math.PI * r, s = '<svg viewBox="0 0 110 110" role="img" aria-label="' + esc(parts.map(function (p) { return p.n + ' ' + pc(100 * p.v / tot); }).join(', ')) + '">';
    var some = parts.filter(function (p) { return p.v > 0; }).length;
    parts.forEach(function (p) { var f = p.v / tot, gap = some > 1 ? 1.5 : 0; if (f > 0) s += '<circle cx="55" cy="55" r="40" fill="none" stroke="' + p.c + '" stroke-width="16" stroke-dasharray="' + Math.max(0.5, f * c - gap) + ' ' + c + '" stroke-dashoffset="' + -a * c + '" transform="rotate(-90 55 55)"><title>' + p.n + ' ' + p.t + '</title></circle>'; a += f; });
    s += '<text class="k" x="55" y="57" text-anchor="middle" style="font-size:15px">' + mid + '</text><text x="55" y="69" text-anchor="middle" style="font-size:8px">' + sub + '</text></svg>';
    el.innerHTML = s + '<div class="hf-leg">' + parts.map(function (p) { return '<span><i style="background:' + p.c + '"></i>' + p.n + '<br><b>' + p.t + '</b> (' + pc(100 * p.v / tot) + ')</span>'; }).join('') + '</div>';
  }

  /* ---- the chain ---- */
  var ratioLine = function () { return 'Debt ratio now <b>' + pc(H.status(C(), R()).ratio) + '</b>'; };
  slider($('chain'), { k: 'feed', label: 'Official price: PIXA per PXS', min: 1, max: 20000, log: 10, sub: function () { return '1 PIXA = <b>' + usd(H.BIGMAC / Math.max(0.01, st.feed)) + '</b> at a $6.22 Big Mac. Further right = cheaper PIXA. ' + ratioLine(); }, on: function () { st.worst = st.feed; } });
  slider($('chain2'), { k: 'pxs', label: 'PXS held outside the DPF', min: 0, max: 300000, log: 1000, sub: function () { return 'Worth ' + big(st.pxs * st.feed) + ' PIXA'; } });
  slider($('chain2'), { k: 'supply', label: 'All PIXA (supply)', min: 1e6, max: 1e9, log: 1e7, sub: function () { return big(st.supply) + ' PIXA'; } });
  slider($('chain2'), { k: 'pxp', label: 'PXP of all accounts, without the two treasuries', min: 1e6, max: 2e8, log: 1e6, sub: function () { var m = st.pxp * st.out / 100; return 'At most <b>' + big(m) + '</b> new PIXA a week, ' + pc(100 * m / st.supply) + ' of supply'; } });
  slider($('chain2'), { k: 'dpf', label: 'PXS in the DPF (does not count)', min: 0, max: 1e6, log: 1000, sub: function () { return 'With the DPF the ratio would read ' + pc(H.status(C(), R()).withDpf); } });
  slider($('chain2'), { k: 'worst', label: 'Cheapest PIXA in the last 3.5 days (PIXA per PXS)', min: 1, max: 20000, log: 10, sub: function () { return 'Only used for creating PXS: the chain takes the lowest price of the window'; } });
  [['out', 'Weekly power out of PXS (% of PXP)', 50], ['inn', 'Weekly power into PXS (% of PXP)', 100]].forEach(function (a) { slider($('rulesl'), { k: a[0], label: a[1], min: 0, max: a[2], step: 0.5, hard: 1 }); });
  [['start', 'PXS payouts start to shrink at (ratio %)'], ['stop', 'Creation and PXS payouts stop at (ratio %)'], ['cut', 'Haircut starts at (ratio %)']].forEach(function (a) { slider($('rulesl'), { k: a[0], label: a[1], min: 1, max: 90, step: 1, hard: 1 }); });

  var PRE = [
    { n: '📄 The review (28 Dec)', s: { feed: 1278, worst: 2029 }, t: 'The figures of the review PDF.' },
    { n: '🔴 Live chain now', live: 1 },
    { n: 'Last hourly feed', s: { feed: 2029, worst: 2029 }, t: 'If the last hourly feed of 28 December holds: over the haircut line.' },
    { n: 'PIXA at $0.12', s: { feed: 51.83, worst: 51.83 }, t: 'The official price of late November.' },
    { n: 'Healthy (8%)', s: { feed: 333, worst: 333 }, t: 'A dearer PIXA: creation open and payouts in full.' },
    { n: 'Between 10% and 15%', s: { feed: 547, worst: 547 }, t: 'Payouts shrink, creation is still open.' },
    { n: 'PIXA halves again', s: { feed: 2556, worst: 2556 }, t: 'Half the price of the review: haircut.' },
    { n: 'PIXA × 10', s: { feed: 127.8, worst: 127.8 }, t: 'Ten times the price of the review.' }];
  function chips(box, list, fn) { list.forEach(function (p) { var b = document.createElement('button'); b.type = 'button'; b.className = 'tu-chip'; b.textContent = p.n; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', function () { fn(p, b); }); box.appendChild(b); p.b = b; }); }
  function chainBase() { ['supply', 'pxs', 'dpf', 'pxp'].forEach(function (k) { st[k] = DEF[k]; }); }
  chips($('presets'), PRE, function (p) { if (p.live) return live(); chainBase(); Object.assign(st, p.s); $('pnote').textContent = p.t; newWorld(); draw(); });
  function rpc(m, a) { return fetch('https://api.pixagram.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: a }) }).then(function (r) { return r.json(); }).then(function (j) { if (!j.result) throw new Error('empty'); return j.result; }); }
  function live() {
    $('pnote').textContent = 'Asking the Pixa node…';
    Promise.all([rpc('condenser_api.get_dynamic_global_properties', []), rpc('database_api.get_feed_history', {}), rpc('condenser_api.get_accounts', [['pixa.omnibus']])]).then(function (a) {
      var g = a[0], fh = a[1], dpf = parseFloat(a[2][0].pxs_balance), pr = function (p) { return p.quote.amount / p.base.amount; }, v = { supply: parseFloat(g.current_supply), dpf: Math.round(dpf), pxs: Math.round(parseFloat(g.current_pxs_supply) - dpf), feed: +pr(fh.market_median_history).toFixed(2), worst: +pr(fh.current_min_history).toFixed(2) };
      if (!Object.keys(v).every(function (k) { return isFinite(v[k]) && v[k] >= 0; }) || !v.supply || !v.feed) throw new Error('bad');
      Object.assign(st, v); st.worst = Math.max(st.worst, st.feed); $('pnote').textContent = 'Live from the Pixa node, ' + g.time.replace('T', ' ') + ' UTC. The PXP total stays at the slider\'s number.'; newWorld(); draw();
    }).catch(function () { $('pnote').textContent = 'The Pixa node did not answer. The numbers are unchanged; try again in a minute.'; });
  }
  $('reset').addEventListener('click', function () { var t = st.tab; st = Object.assign({}, DEF); st.tab = t; off = {}; $('pnote').textContent = 'Everything is back at the review of 28 December.'; newWorld(); draw(); });
  $('rreset').addEventListener('click', function () { ['out', 'inn', 'start', 'stop', 'cut'].forEach(function (k) { st[k] = DEF[k]; }); draw(); });
  $('link').addEventListener('click', function () {
    var h = Object.keys(DEF).filter(function (k) { return st[k] !== DEF[k]; }).map(function (k) { return k + '=' + st[k]; }).join('&'), u = location.href.split('#')[0] + (h ? '#' + h : ''), b = $('link'), say = function (m) { b.textContent = m; setTimeout(function () { b.textContent = '🔗 Copy a link to this setup'; }, 2500); };
    if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { say('✓ Copied (the login is still needed)'); }, function () { prompt('Copy this link', u); }); else prompt('Copy this link', u);
  });

  function drawTop() {
    var c = C(), r = R(), s = H.status(c, r), el = $('gauge'), w = Math.max(260, el.clientWidth || 500), max = Math.max(60, Math.ceil(Math.max(s.ratio, r.cut) / 10) * 10 + (s.ratio > 55 ? 5 : 0)); max = Math.min(100, max);
    var X = function (v) { return 4 + (w - 8) * Math.min(max, v) / max; }, z = [[0, r.start, 0], [r.start, r.stop, 1], [r.stop, Math.max(r.stop, r.cut), 2], [Math.max(r.stop, r.cut), max, 3]];
    var g = '<div class="hf-big">' + pc(s.ratio) + '</div><svg viewBox="0 0 ' + w + ' 74" height="74" role="img" aria-label="Debt ratio ' + pc(s.ratio) + '">';
    z.forEach(function (q) { if (q[1] > q[0]) g += '<rect x="' + (X(q[0]) + 1) + '" y="22" width="' + Math.max(0, X(q[1]) - X(q[0]) - 2) + '" height="22" rx="3" fill="var(--z' + q[2] + ')"/>'; });
    var lx = -99; [r.start, r.stop, r.cut].forEach(function (v) { if (X(v) - lx < 25) return; lx = X(v); g += '<text x="' + X(v) + '" y="60" text-anchor="middle">' + v + '%</text>'; });
    var m = X(s.ratio); g += '<path d="M' + m + ' 46l-8 -28h16z" fill="var(--ink)" stroke="var(--card)" stroke-width="1.5"/><text class="k" x="' + Math.min(w - 24, Math.max(24, m)) + '" y="12" text-anchor="middle">' + pc(s.ratio) + '</text></svg>';
    el.innerHTML = g;
    var li = function (k, i, t, b) { return '<div class="hf-light hf-light--' + k + '"><b>' + i + ' ' + t + '</b>' + b + '</div>'; };
    $('lights').innerHTML = (s.open ? li('g', '✓', 'Creating PXS: open', 'Room for ' + f0(Math.max(0, r.stop / (100 - r.stop) * c.supply / c.feed - c.pxs)) + ' more PXS') : li('b', '✕', 'Creating PXS: closed', 'Opens again under ' + r.stop + '%')) +
      (s.print >= 100 ? li('g', '✓', 'PXS payouts: in full', 'Authors and the DPF') : s.print > 0 ? li('w', '▾', 'PXS payouts: ' + pc(s.print), 'Authors get the rest in PIXA') : li('b', '✕', 'PXS payouts: none', 'Authors get PIXA instead')) +
      (s.haircut > 0.05 ? li('b', '✂', 'Haircut: ' + pc(s.haircut), '1 PXS converts for ' + f0(s.eff) + ' instead of ' + f0(c.feed) + ' PIXA') : li('g', '✓', 'No haircut', '1 PXS converts for ' + f0(c.feed) + ' PIXA'));
    donut($('donut'), [{ n: 'PIXA', v: c.supply, t: big(c.supply), c: 'var(--c1)' }, { n: 'PXS, as PIXA', v: s.value, t: big(s.value), c: 'var(--c2)' }], pc(s.ratio), 'is PXS');
  }

  /* ---- one account ---- */
  var WHO = [
    { n: '🎨 Artist cashing out', d: 'out', s: { own: 400000, lin: 0, lout: 0, have: 120, amt: 120 } }, { n: '🖼️ Collector buying in', d: 'in', s: { own: 2000000, lin: 0, lout: 0, have: 20, amt: 500 }, c: { feed: 333, worst: 333 } },
    { n: '🌱 Newcomer, no PXP', d: 'out', s: { own: 0, lin: 0, lout: 0, have: 60, amt: 60 } }, { n: '🤝 Newcomer who leases', d: 'out', s: { own: 0, lin: 1600000, lout: 0, have: 60, amt: 60 } },
    { n: '🐋 Large holder', d: 'out', s: { own: 930000, lin: 0, lout: 0, have: 14860, amt: 14860 } }, { n: '🏦 Staker with little PXS', d: 'out', s: { own: 5000000, lin: 0, lout: 0, have: 150, amt: 150 } }, { n: '💸 Leases everything out', d: 'out', s: { own: 1000000, lin: 0, lout: 1000000, have: 100, amt: 100 } }];
  chips($('who'), WHO, function (p) { Object.assign(st, p.s, { dir: p.d }); if (p.c) { chainBase(); Object.assign(st, p.c); $('pnote').textContent = 'Chain set to a healthy 8% ratio, because creation is closed today.'; } draw(); });
  $('dir').querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { st.dir = b.dataset.d; draw(); }); });
  slider($('mesl'), { k: 'amt', label: 'PXS to convert or create', min: 0, max: 20000, log: 1, sub: function () { return 'Worth ' + big(st.amt * st.feed) + ' PIXA, ' + usd(st.amt * H.BIGMAC); } });
  slider($('mesl'), { k: 'own', label: 'Own PXP', min: 0, max: 2e7, log: 1000 });
  slider($('mesl'), { k: 'lin', label: 'PXP leased in', min: 0, max: 2e7, log: 1000 });
  slider($('mesl'), { k: 'lout', label: 'PXP leased out', min: 0, max: 2e7, log: 1000, sub: function () { return 'PXP that counts: <b>' + big(Math.max(0, st.own - st.lout + st.lin)) + '</b>'; } });
  slider($('mesl'), { k: 'have', label: 'PXS already held (for the ceiling on creation)', min: 0, max: 20000, log: 1 });
  check($('mesl'), 'stake', 'Stake the PIXA received, for more power the next week');
  slider($('cmpsl'), { k: 'mkt', label: 'Market price against the official price (%)', min: -90, max: 50, step: 1, sub: function () { return '1 PXS sells for ' + f0(st.feed * (1 + st.mkt / 100)) + ' PIXA'; } });
  slider($('cmpsl'), { k: 'fee', label: 'Price of leasing, as % of the amount converted', min: 0, max: 50, step: 0.5, sub: function () { return 'The market sets it. It works like an exit fee, paid to PXP holders.'; } });
  function acct() { return { own: st.own, inn: st.lin, outl: Math.min(st.lout, st.own), pxs: st.amt, stake: !!st.stake }; }
  function row(a, b) { return '<li><span>' + a + '</span><b>' + b + '</b></li>'; }
  function drawMe() {
    var c = C(), r = R(), a = acct(), res;
    SLrow('stake', st.dir === 'out'); SLrow('have', st.dir === 'in');
    $('dir').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.d === st.dir); });
    if (st.dir === 'out') {
      var p = H.planOut(a, c, r), per = p.power / p.eff;
      res = st.amt <= 0 ? '<p class="hf-hero">Nothing to convert</p>' : p.n === Infinity && !p.power ? '<p class="hf-hero">Not possible: no PXP</p><div class="hf-why">Lease PXP from another account, stake some PIXA, or sell the PXS on the market.</div>' : '<p class="hf-hero">Done in ' + wk(p.n) + '</p>';
      res += '<ul class="hf-list">' + row('Weekly power', big(p.power) + ' PIXA') + row('That is', f0(per) + ' PXS a week') + row('First payment', f0(Math.min(per, st.amt) * p.eff) + ' PIXA, 3.5 days after converting') + row('In total', f0(p.power ? p.got : 0) + ' PIXA') + row('PXP to finish in one week', big(st.amt * p.eff / (r.out / 100 || 1e-9))) + (p.eff < c.feed - 0.01 ? row('Lost to the haircut', f0(st.amt * (c.feed - p.eff)) + ' PIXA') : '') + '</ul>';
      $('meres').innerHTML = res; $('meth').textContent = 'PXS left after each week';
      var ws = [{ left: st.amt }].concat(p.weeks), k = Math.max(1, Math.ceil(ws.length / 400)), q = ws.map(function (x, i) { return [i, x.left]; }).filter(function (x, i) { return i % k === 0 || i === ws.length - 1; }); if (q.length < 2) q = [[0, st.amt], [10, st.amt]];
      chart($('mech'), { xs: q.map(function (x) { return x[0]; }), series: [{ name: 'PXS left', ys: q.map(function (x) { return x[1]; }), c: 'var(--c1)', step: 1 }], ymin: 0, yf: big, tf: function (v) { return f0(v) + ' PXS'; }, tt: function (v) { return 'After week ' + v; }, xf: function (v) { return v ? 'wk ' + v : 'now'; }, alt: 'PXS left week by week' });
    } else {
      a.pxs = st.have; var g = H.planIn(a, c, r, st.amt), WHY = { closed: 'Creation is closed: the debt ratio is ' + pc(H.status(c, r).ratio) + ', the limit is ' + r.stop + '%. Until it falls, PXS can only be bought on the market.', room: 'Only ' + f0(g.room) + ' PXS fit before the whole chain reaches ' + r.stop + '%.', ceiling: 'Ceiling: this account may hold PXS worth at most its own PXP, so ' + f0(g.ceiling) + ' more. Leased PXP does not raise it.', weekly: 'More than one week of power: it takes several weeks.' };
      res = '<p class="hf-hero">' + (g.total <= 0 ? 'Not possible now' : g.n === Infinity ? 'Not possible: no weekly power' : f0(g.now) + ' PXS at once' + (g.n > 1 ? ', ' + f0(g.total) + ' in ' + wk(g.n) : '')) + '</p>' + g.why.map(function (y) { return '<div class="hf-why">' + WHY[y] + '</div>'; }).join('') +
        '<ul class="hf-list">' + row('Weekly power', f0(g.weekly) + ' PXS a week') + row('Locked for 3.5 days (200%)', f0(g.lock) + ' PIXA') + row('Cost in the end, with the 5% fee', f0(g.finalCost) + ' PIXA') + row('Debt ratio after this step', pc(g.after)) + row('Time to convert it back out', wk(H.planOut({ own: st.own, inn: st.lin, outl: Math.min(st.lout, st.own), pxs: Math.max(0, g.total), stake: false }, c, r).n)) + '</ul>';
      $('meres').innerHTML = res; $('meth').textContent = 'PXS created after each week';
      var n = Math.min(400, isFinite(g.n) ? Math.max(1, g.n) : 10), xs = [], ys = []; for (var i = 0; i <= n; i++) { xs.push(i); ys.push(Math.min(g.total, g.weekly * i)); }
      chart($('mech'), { xs: xs, series: [{ name: 'PXS created', ys: ys, c: 'var(--c1)', step: 1 }], ymin: 0, yf: big, tf: function (v) { return f0(v) + ' PXS'; }, tt: function (v) { return 'After week ' + v; }, xf: function (v) { return v ? 'wk ' + v : 'now'; }, alt: 'PXS created week by week' });
    }
    var b = acct(); b.stake = false; var p1 = H.planOut(b, c, r); b.stake = true; var p2 = H.planOut(b, c, r), ef = H.effFeed(c, r), need = Math.max(0, st.amt * ef / (r.out / 100 || 1e-9) - Math.max(0, st.own - Math.min(st.lout, st.own) + st.lin)), full = st.amt * ef;
    var rows = [['Old rule (today)', full, '3.5 days'], ['HF32, own power', p1.n === Infinity ? 0 : full, p1.n === Infinity ? 'never' : wk(p1.n)], ['HF32, staking payouts', p2.n === Infinity ? 0 : full, p2.n === Infinity ? 'never' : wk(p2.n) + ', paid as PXP'], ['HF32, leasing ' + big(need) + ' PXP', full * (need > 0 ? 1 - st.fee / 100 : 1), '1 week'], ['Market', st.amt * c.feed * (1 + st.mkt / 100), 'at once']];
    var mx = Math.max.apply(null, rows.map(function (x) { return x[1]; })); $('cmpb').innerHTML = bars(rows.map(function (x, i) { return { n: x[0] + '<br><span class="hf-sub">' + x[2] + '</span>', v: x[1], t: big(x[1]) + ' PIXA', c: i === 0 ? 'var(--axis)' : i === 4 ? 'var(--c2)' : 'var(--c1)' }; }), mx);
  }
  function SLrow(k, on) { var e = root.querySelector('.hf-sl[data-k="' + k + '"]'); if (!e && k === 'stake') e = $('mesl').querySelector('.hf-chk'); if (e) e.style.display = on ? '' : 'none'; }

  /* ---- sandbox ---- */
  var OPS = [['send-pixa', 'Send PIXA', 2, 'PIXA'], ['send-pxs', 'Send PXS', 2, 'PXS'], ['nft', 'Buy an NFT with PXS', 2, 'PXS'], ['out', 'Convert PXS → PIXA', 1, 'PXS'], ['in', 'Create PXS from PIXA', 1, 'PXS'], ['stake', 'Stake PIXA as PXP', 1, 'PIXA'], ['lease', 'Lease PXP to someone', 2, 'PXP'], ['unlease', 'Call leased PXP back', 2, ''], ['sell', 'Sell PXS on the market', 1, 'PXS'], ['buy', 'Buy PXS on the market', 1, 'PXS'], ['wait', 'Let days pass', 0, 'days']];
  var world, sc = null, si = 0, last = {};
  var SC = [
    { n: '🎨 Sell art, cash out', s: [['Ben buys a pixel art NFT from Ana for 20 PXS. Payments in PXS have no limit and need no PXP.', { type: 'nft', from: 'ben', to: 'ana', amt: 20 }], ['Ana converts part of her PXS. Her 400,000 PXP set how much she can do this week.', { type: 'out', from: 'ana', amt: 'max' }], ['She tries 50 more at once. The weekly power is used up, so the chain refuses.', { type: 'out', from: 'ana', amt: 50 }], ['Half a week later the PIXA arrives, and half of the power is back.', { type: 'wait', amt: 3.5 }]] },
    { n: '🌱 No PXP at all', s: [['Dan was paid 60 PXS but has no PXP. Converting is refused.', { type: 'out', from: 'dan', amt: 60 }], ['The market has no such rule. Dan sells 30 PXS there, at the market price.', { type: 'sell', from: 'dan', amt: 30 }], ['For the rest, Cleo leases him 1,000,000 PXP.', { type: 'lease', from: 'cleo', to: 'dan', amt: 1e6 }], ['Now Dan can convert with leased power.', { type: 'out', from: 'dan', amt: 'max' }], ['The payment comes after 3.5 days.', { type: 'wait', amt: 3.5 }], ['Cleo calls her PXP back. It is blocked for seven days, so nobody can use it twice in a week.', { type: 'unlease', from: 'cleo', to: 'dan', amt: 1 }]] },
    { n: '🖼️ Create PXS for an NFT', c: { feed: 333, worst: 333 }, s: [['On a healthy chain (8% ratio) Ben creates 200 PXS. Twice the cost is locked, and the PXS is there at once.', { type: 'in', from: 'ben', amt: 200 }], ['He spends 150 on a drop by Ana.', { type: 'nft', from: 'ben', to: 'ana', amt: 150 }], ['After 3.5 days the part of the lock that was not needed comes back.', { type: 'wait', amt: 3.5 }], ['He converts the PXS he has left back to PIXA. In and out share one weekly power, so this uses what remains of it.', { type: 'out', from: 'ben', amt: 'max' }]] },
    { n: '🚫 Creation closed', s: [['Today the debt ratio is over 15%, so Ben cannot create PXS.', { type: 'in', from: 'ben', amt: 50 }], ['He buys 50 PXS on the market instead. No new PXS comes into being.', { type: 'buy', from: 'ben', amt: 50 }], ['And he buys his NFT.', { type: 'nft', from: 'ben', to: 'ana', amt: 50 }]] },
    { n: '🐋 A whale runs for the exit', s: [['Eve tries to convert all of her 9,000 PXS at once, as she could today.', { type: 'out', from: 'eve', amt: 9000 }], ['She takes what the weekly power allows.', { type: 'out', from: 'eve', amt: 'max' }], ['Cleo leases her 4,000,000 PXP: the exit gets faster, and Cleo earns the fee.', { type: 'lease', from: 'cleo', to: 'eve', amt: 4e6 }], ['Eve converts again with the leased power.', { type: 'out', from: 'eve', amt: 'max' }], ['A week passes.', { type: 'wait', amt: 7 }], ['She stakes 100,000 PIXA for more power next week.', { type: 'stake', from: 'eve', amt: 1e5 }], ['And converts again.', { type: 'out', from: 'eve', amt: 'max' }]] },
    { n: '✂️ Split over two accounts', s: [['Eve sends half of her PXS to Dan, hoping for two weekly powers.', { type: 'send-pxs', from: 'eve', to: 'dan', amt: 4500 }], ['Dan has no PXP, so this gains nothing.', { type: 'out', from: 'dan', amt: 10 }], ['She leases him half of her PXP. Now each has half the power.', { type: 'lease', from: 'eve', to: 'dan', amt: 5e5 }], ['Eve converts with her half…', { type: 'out', from: 'eve', amt: 'max' }], ['…and Dan with his. Together it is exactly what Eve could do alone.', { type: 'out', from: 'dan', amt: 'max' }]] },
    { n: '👋 Just send a friend some', s: [['Ben sends Dan 1,000 PIXA. A normal transfer, nothing changes in HF32.', { type: 'send-pixa', from: 'ben', to: 'dan', amt: 1000 }], ['Ana sends him 5 PXS. Also free of any limit.', { type: 'send-pxs', from: 'ana', to: 'dan', amt: 5 }]] },
    { n: '📉 Over the haircut line', c: { feed: 2556, worst: 2556 }, s: [['PIXA has halved. The ratio is over 30%, so each PXS converts for less than the feed says.', { type: 'out', from: 'cleo', amt: 0 }], ['Cleo gets 50 PXS from Eve.', { type: 'send-pxs', from: 'eve', to: 'cleo', amt: 50 }], ['She converts them. Compare the PIXA with 50 × the official price.', { type: 'out', from: 'cleo', amt: 50 }], ['The payment comes.', { type: 'wait', amt: 3.5 }]].slice(1) }];
  function newWorld(c) { world = H.world(Object.assign(C(), c || {}), R()); if (!c) { sc = null; si = 0; } }
  chips($('sc'), SC, function (p) { newWorld(p.c || {}); sc = p; si = 0; say(null); last = {}; drawPlay(); });
  var form = $('form'), names = ['ana', 'ben', 'cleo', 'dan', 'eve'], opts = function (d) { return names.map(function (k) { return '<option value="' + k + '"' + (k === d ? ' selected' : '') + '>' + k[0].toUpperCase() + k.slice(1) + '</option>'; }).join(''); };
  form.innerHTML = '<label class="w">Action<select name="type" data-no-search>' + OPS.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select></label><label>Account<select name="from">' + opts('ana') + '</select></label><label>To<select name="to">' + opts('ben') + '</select></label><label><span class="u">Amount</span><input name="amt" inputmode="decimal" value="10"></label><button type="button" class="tu-btn tu-btn--ghost" id="hf-max">Max</button><button type="submit" class="tu-btn tu-btn--primary">Do it</button><button type="button" class="tu-btn" id="hf-day">⏩ 1 day</button><button type="button" class="tu-btn" id="hf-wk">⏩ 1 week</button><button type="button" class="tu-btn tu-btn--ghost" id="hf-new">Start over</button>';
  function say(r) { var m = $('msg'); m.textContent = r ? r.msg : ''; m.className = 'hf-msg' + (r ? r.ok ? ' is-ok' : ' is-bad' : ''); }
  function formShape() { var o = OPS.filter(function (x) { return x[0] === form.type.value; })[0], n = o[2]; form.from.parentNode.hidden = n < 1; form.to.parentNode.hidden = n < 2; form.amt.parentNode.hidden = o[0] === 'unlease'; form.querySelector('.u').textContent = o[3] === 'days' ? 'Days' : 'Amount, ' + o[3]; $('max').hidden = n < 1 || o[0] === 'unlease'; }
  function maxOf(t, k) { var a = world.acc[k], v = t === 'out' ? H.maxOut(world, k) : t === 'in' ? H.maxIn(world, k) : t === 'send-pixa' || t === 'stake' ? a.pixa : t === 'lease' ? Math.max(0, a.pxp - H.leased(world, k, 'from') - H.blocked(world, k) - a.used) : t === 'buy' ? a.pixa / (world.c.feed * (1 + world.market / 100)) : a.pxs; return Math.floor(v * 1000 + 1e-6) / 1000; }
  form.type.addEventListener('change', formShape); $('max').addEventListener('click', function () { form.amt.value = maxOf(form.type.value, form.from.value); });
  function run(op) { if (op.amt === 'max') op = Object.assign({}, op, { amt: maxOf(op.type, op.from) }); world.R = R(); world.market = st.mkt; last = op; var r = H.act(world, op); say(r); drawPlay(); }
  form.addEventListener('submit', function (e) { e.preventDefault(); run({ type: form.type.value, from: form.from.value, to: form.to.value, amt: form.type.value === 'unlease' ? 1 : parseFloat(form.amt.value.replace(/,/g, '')) }); });
  $('day').addEventListener('click', function () { run({ type: 'wait', amt: 1 }); }); $('wk').addEventListener('click', function () { run({ type: 'wait', amt: 7 }); }); $('new').addEventListener('click', function () { newWorld(); say(null); last = {}; drawPlay(); });
  function drawPlay() {
    var s = $('story'); s.hidden = !sc;
    if (sc) { var fin = si >= sc.s.length; s.innerHTML = '<b>' + sc.n + '</b> <span class="hf-sub">' + (fin ? 'finished' : 'step ' + (si + 1) + ' of ' + sc.s.length) + '</span><p>' + (fin ? 'That is the whole example. Go on with the form, or pick another one.' : sc.s[si][0]) + '</p>' + (fin ? '' : '<button type="button" class="tu-btn tu-btn--primary">Next step ▸</button>') + '<button type="button" class="tu-btn tu-btn--ghost">Restart</button>'; var b = s.querySelectorAll('button'); if (!fin) b[0].addEventListener('click', function () { var op = sc.s[si][1]; si++; run(op); var nb = $('story').querySelector('button'); if (nb) nb.focus({ preventScroll: true }); }); b[b.length - 1].addEventListener('click', function () { newWorld(sc.c || {}); si = 0; say(null); last = {}; drawPlay(); }); }
    $('sc').querySelectorAll('button').forEach(function (b, i) { b.setAttribute('aria-pressed', SC[i] === sc); });
    $('accs').innerHTML = names.map(function (k) { var a = world.acc[k], e = H.eff(world, k), fr = H.free(world, k), li = H.leased(world, k, 'to'), lo = H.leased(world, k, 'from'), bl = H.blocked(world, k), pend = world.pend.filter(function (p) { return p.k === k; });
      return '<div class="hf-acc' + (last.from === k || last.to === k ? ' is-on' : '') + '"><h4>' + a.name + ' <span class="hf-sub">' + a.role + '</span></h4>' + [['PIXA', f0(a.pixa)], ['PXS', f0(a.pxs)], ['PXP', f0(a.pxp)]].map(function (r) { return '<div class="r"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') + (li ? '<div class="hf-sub">+ ' + big(li) + ' leased in</div>' : '') + (lo ? '<div class="hf-sub">− ' + big(lo) + ' leased out</div>' : '') + (bl ? '<div class="hf-sub">− ' + big(bl) + ' blocked</div>' : '') +
        '<div class="hf-bar__t" role="img" aria-label="Weekly power left"><div class="hf-bar__f" style="width:' + (e ? 100 * fr / e : 0) + '%"></div></div><div class="hf-sub">' + (e ? 'Power left ' + Math.round(100 * fr / e) + '%: ' + f0(fr * world.R.out / 100 / H.effFeed(world.c, world.R)) + ' PXS out' : 'No weekly power') + '</div>' + pend.map(function (p) { return '<div class="hf-sub">⏳ ' + (p.kind === 'out' ? f0(p.pxs) + ' PXS on the way out' : f0(p.lock) + ' PIXA locked') + ', ' + (p.at - world.t).toFixed(1) + ' days</div>'; }).join('') + '</div>'; }).join('');
    $('log').innerHTML = world.log.slice().reverse().map(function (l) { return '<li' + (l.ok ? '' : ' class="no"') + '>Day ' + (Math.round(l.t * 10) / 10) + ': ' + esc(l.m) + '</li>'; }).join('') || '<li>Nothing yet.</li>';
    var s2 = H.status(world.c, world.R); $('wchain').innerHTML = '<ul class="hf-list">' + row('Day', Math.round(world.t * 10) / 10) + row('Debt ratio', s2.ratio.toFixed(2) + '%') + row('Creating PXS', s2.open ? 'open' : 'closed') + row('Haircut', pc(s2.haircut)) + row('1 PXS, official', f0(world.c.feed) + ' PIXA') + row('1 PXS, market', f0(world.c.feed * (1 + st.mkt / 100)) + ' PIXA') + row('All PIXA', f0(world.c.supply)) + row('PXS outside the DPF', f0(world.c.pxs)) + '</ul><p class="tu-note">It copies the chain sliders when you change them, and starts over. The market price is the slider in “One account”.</p>';
  }

  /* ---- everyone leaves ---- */
  var EX = [{ n: 'No leasing', s: { lease: 0, xst: 0, old: 0, drift: 0, impact: 0, join: 100 } }, { n: 'Payouts staked', s: { lease: 0, xst: 1, old: 0, drift: 0, impact: 0, join: 100 } }, { n: 'All PXP leased', s: { lease: 100, xst: 0, old: 0, drift: 0, impact: 0, join: 100 } }, { n: 'Old rule: a bank run', s: { lease: 0, xst: 0, old: 1, drift: 0, impact: 2, join: 100 } }, { n: 'Spiral with leasing', s: { lease: 100, xst: 0, old: 0, drift: 0, impact: 6, join: 100 } }, { n: 'PIXA falls 5% a week', s: { lease: 0, xst: 0, old: 0, drift: -5, impact: 0, join: 100 } }, { n: 'PIXA rises 5% a week', s: { lease: 0, xst: 0, old: 0, drift: 5, impact: 0, join: 100 } }];
  chips($('exp'), EX, function (p) { Object.assign(st, p.s); draw(); });
  slider($('exsl'), { k: 'lease', label: 'Share of all PXP that is leased to those who leave (%)', min: 0, max: 100, step: 1, hard: 1 });
  slider($('exsl'), { k: 'join', label: 'Share of PXS that wants to leave (%)', min: 0, max: 100, step: 1, hard: 1 });
  slider($('exsl'), { k: 'drift', label: 'PIXA price change per week, for other reasons (%)', min: -30, max: 30, step: 0.5, hard: 1 });
  slider($('exsl'), { k: 'impact', label: 'Price reaction: fall in % for each 1% of new PIXA', min: 0, max: 20, step: 0.5, hard: 1, sub: function () { return '0 = none, 1 = plain dilution, more = a spiral'; } });
  slider($('exsl'), { k: 'xw', label: 'Weeks to show', min: 4, max: 420, step: 1, hard: 1 });
  var exc = document.createElement('div'); $('exsl').appendChild(exc); check(exc, 'xst', 'Holders stake the PIXA they receive'); check(exc, 'old', 'Use today\'s rule instead (no weekly power)');
  function drawExit() {
    var c = C(), r = R(), o = { lease: st.lease, stake: !!st.xst, join: st.join, drift: st.drift, impact: st.impact, rule: st.old ? 'old' : 'new' }, all = H.exodus(c, r, Object.assign({ weeks: 520 }, o)), n = Math.max(4, Math.round(st.xw)), w = all.weeks.slice(0, n + 1), xs = w.map(function (p) { return p.w; });
    EX.forEach(function (p) { p.b.setAttribute('aria-pressed', Object.keys(p.s).every(function (k) { return st[k] === p.s[k]; })); });
    var tile = function (a, b, d) { return '<div class="tu-stat"><div class="tu-stat__label">' + a + '</div><div class="tu-stat__value">' + b + '</div><div class="tu-stat__sub">' + d + '</div></div>'; }, end = w[w.length - 1];
    $('exst').innerHTML = tile('First week', big(all.first), 'new PIXA, ' + pc(100 * all.first / c.supply) + ' of supply') + tile('Ratio under ' + r.stop + '%', all.under === null ? 'not in 10 years' : all.under === 0 ? 'already' : 'week ' + all.under, 'creation opens again') + tile('Highest ratio', pc(Math.max.apply(null, w.map(function (p) { return p.ratio; }))), 'in the weeks shown') + tile('Largest holder out', all.done[0] === null ? 'over 10 years' : wk(all.done[0]), 'about ' + f0(c.pxs * 0.4935) + ' PXS') + tile('New PIXA by week ' + n, big(end.supply - c.supply), '+' + pc(100 * (end.supply / c.supply - 1)) + ' supply');
    var wl = function (v) { return v ? 'wk ' + v : 'now'; }, tt = function (v) { return 'Week ' + v; };
    chart($('exr'), { xs: xs, series: [{ name: 'Debt ratio', ys: w.map(function (p) { return p.ratio; }), c: 'var(--c1)' }], refs: [{ y: r.stop, t: 'creation opens under ' + r.stop + '%' }, { y: r.cut, t: 'haircut from ' + r.cut + '%' }], ymin: 0, yf: function (v) { return Math.round(v) + '%'; }, tf: pc, xf: wl, tt: tt, alt: 'Debt ratio week by week' });
    var z = w.slice(1); chart($('exn'), { bars: 1, xs: z.map(function (p) { return p.w; }), series: [{ name: 'New PIXA', ys: z.map(function (p) { return p.issued; }), c: 'var(--c1)' }], ymin: 0, h: 190, yf: big, tf: function (v) { return f0(v) + ' new PIXA'; }, xf: wl, tt: tt, xt: ticks(1, n, 7).map(Math.round), alt: 'New PIXA per week' });
    chart($('exf'), { xs: xs, series: [{ name: 'Price', ys: w.map(function (p) { return p.usd; }), c: 'var(--c1)' }], ymin: 0, h: 170, yf: usd, xf: wl, tt: tt, alt: 'Dollar price of PIXA' });
    var hs = H.holders(c.pxs); $('exh').innerHTML = bars(hs.map(function (h, i) { return { n: h.name + (h.n > 1 ? ' (' + h.n + ')' : ''), v: h.pxs, t: f0(h.pxs) + ' PXS, out ' + (all.done[i] === null ? 'after 10+ years' : 'in ' + wk(all.done[i])), c: 'var(--c1)' }; }), c.pxs);
    var k = Math.max(1, Math.ceil(n / 26)); $('ext').innerHTML = '<table class="tu-table"><thead><tr><th>Week</th><th>Ratio</th><th>New PIXA</th><th>All PIXA</th><th>PXS left</th><th>PIXA per PXS</th><th>Haircut</th></tr></thead><tbody>' + w.filter(function (p, i) { return i % k === 0; }).map(function (p) { return '<tr><td>' + p.w + '</td><td>' + pc(p.ratio) + '</td><td>' + f0(p.issued) + '</td><td>' + big(p.supply) + '</td><td>' + f0(p.pxs) + '</td><td>' + f0(p.feed) + '</td><td>' + pc(p.hair) + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  /* ---- the week of 26 November ---- */
  slider($('wksl'), { k: 'win', label: 'Weekly power into PXS (% of PXP)', min: 0, max: 50, step: 0.5, hard: 1, sub: function () { return 'HF32: 10%'; } });
  slider($('wksl'), { k: 'wle', label: 'PXP leased by those accounts', min: 0, max: 1.2e7, step: 1e5, sub: function () { return big(st.wle) + ' PXP. The PDF: 7.8M would have let the whole week through'; } });
  var DAY = function (d) { return d <= 10 ? (20 + Math.floor(d)) + ' Nov' : (Math.floor(d) - 10) + ' Dec'; };
  function drawWeek() {
    var q = H.replay(st.win, st.wle), T = H.REPLAY.total; $('wkb').innerHTML = '<p class="hf-hero">' + f0(q.through) + ' of ' + f0(T) + ' PXS get through</p><p class="hf-res">The debt ratio of 28 December would be <b>' + pc(q.ratio) + '</b> instead of 25.0%, all else equal.</p>' + bars([{ n: 'As it happened', v: T, t: f0(T), c: 'var(--axis)' }, { n: 'Ceiling of own PXP alone', v: T, t: f0(T), c: 'var(--axis)' }, { n: 'With these sliders', v: q.through, t: f0(q.through) }], T);
    var P = [[0, .13], [5.3, .13], [5.4, .12], [12.8, .12], [12.9, .108], [14.1, .108], [14.2, .03], [14.4, .027], [15.8, .025], [16.6, .022], [16.8, .015], [17.2, .010], [17.6, .0077], [18.3, .0064], [18.5, .0056], [21, .0055]], he = { 1.5: .0457, 2.5: .0428, 4.5: .0331, 8.5: .0244, 9.5: .0256, 10.5: .0275, 12.5: .0235, 13.5: .0263, 14.5: .0097, 15.5: .0054, 20.5: .0021 }, cs = { 1.5: .2, 2.5: .119, 3.5: .117, 8.5: .0525, 9.5: .097, 10.5: .0904, 14.5: .0565 };
    var xs = []; P.forEach(function (p) { xs.push(p[0]); }); Object.keys(he).concat(Object.keys(cs)).forEach(function (k) { if (xs.indexOf(+k) < 0) xs.push(+k); }); xs.sort(function (a, b) { return a - b; });
    var off_ = function (x) { var v = P[0][1]; P.forEach(function (p) { if (p[0] <= x) v = p[1]; }); return v; };
    chart($('wkp'), { xs: xs, series: [{ name: 'Official price', ys: xs.map(off_), c: 'var(--c1)', step: 1 }, { name: 'Hive Engine, daily average', ys: xs.map(function (x) { return he[x] || null; }), c: 'var(--c2)', dots: 1 }, { name: 'Coinstore, daily average', ys: xs.map(function (x) { return cs[x] || null; }), c: 'var(--c3)', dots: 1, sq: 1 }], log: 1, ymin: .0015, ymax: .25, yt: [.002, .005, .01, .02, .05, .1, .2], yf: usd, shade: [6, 13], xt: [0, 3, 6, 9, 12, 15, 18, 21], xf: DAY, h: 270, alt: 'Official and traded prices, 20 November to 11 December' });
    chart($('wkd'), { bars: 1, lab: 1, xs: H.REPLAY.days.map(function (d) { return d[0]; }), xt: H.REPLAY.days.map(function (d) { return d[0]; }), series: [{ name: 'PXS created', ys: H.REPLAY.days.map(function (d) { return d[1]; }), c: 'var(--c1)' }], ymin: 0, h: 180, yf: f0, alt: 'PXS created per day' });
  }

  /* ---- the feed ---- */
  var off = {};
  slider($('fsl'), { k: 'shift', label: 'Move every feed by (%)', min: -60, max: 100, step: 1, sub: function () { return 'Plus = every witness sees a cheaper PIXA'; } });
  slider($('lagsl'), { k: 'lagto', label: 'The hourly feed goes to (PIXA per PXS)', min: 50, max: 20000, log: 50, sub: function () { return 'From ' + f0(st.feed) + ', the official price on the left'; } });
  slider($('lagsl'), { k: 'ramp', label: 'Over how many hours', min: 0, max: 240, step: 4, hard: 1, sub: function () { return st.ramp ? '' : '0 = a jump'; } });
  $('dotall').addEventListener('click', function () { off = {}; draw(); });
  function drawFeed() {
    var r = R(), c = C(), el = $('dots'), feeds = H.witnessFeeds(st.shift), on = feeds.filter(function (f, i) { return !off[i]; }), med = H.witnessMedian(on), rt = function (f) { return H.ratio(H.SNAP.pxs, f, H.SNAP.supply); };
    if (el.clientWidth) {
      var w = W(el), h = 190, lo = 0, hi = Math.max(50, Math.ceil(rt(Math.max.apply(null, feeds)) / 10) * 10), X = function (v) { return 14 + (w - 28) * (v - lo) / (hi - lo); }, s = '<svg viewBox="0 0 ' + w + ' ' + h + '" height="' + h + '" role="group" aria-label="Debt ratio by witness">', cols = [];
      [[r.stop, 'creation stops'], [r.cut, 'haircut']].forEach(function (l, i) { s += '<line x1="' + X(l[0]) + '" x2="' + X(l[0]) + '" y1="' + (i ? 16 : 16) + '" y2="140" stroke="var(--ink2)" stroke-dasharray="5 4"/><text x="' + (X(l[0]) + 5) + '" y="24">' + l[1] + ' ' + l[0] + '%</text>'; });
      ticks(lo, hi, 5).forEach(function (v) { s += '<text x="' + X(v) + '" y="157" text-anchor="middle">' + v + '%</text>'; });
      feeds.forEach(function (f, i) { var x = X(rt(f)), y = 0; while (cols.some(function (q) { return q[1] === y && Math.abs(q[0] - x) < 17; })) y++; cols.push([x, y]); s += '<circle class="hf-dot" tabindex="0" role="button" aria-pressed="' + !off[i] + '" data-i="' + i + '" cx="' + x + '" cy="' + (130 - y * 18) + '" r="8" fill="' + (off[i] ? 'var(--card)' : 'var(--c1)') + '" stroke="' + (off[i] ? 'var(--ink2)' : 'var(--card)') + '" stroke-width="1.5"><title>Witness ' + (i + 1) + ': ' + f0(f) + ' PIXA per PXS, ratio ' + pc(rt(f)) + '</title></circle>'; });
      s += '<line x1="14" x2="' + (w - 14) + '" y1="140" y2="140" stroke="var(--axis)"/>'; if (med) { var mx = X(rt(med)); s += '<path d="M' + mx + ' 161l-7 11h14z" fill="var(--c2)"/><text class="k" x="' + Math.min(w - 60, Math.max(60, mx)) + '" y="186" text-anchor="middle">median ' + pc(rt(med)) + '</text>'; }
      el.innerHTML = s + '</svg>';
      el.querySelectorAll('.hf-dot').forEach(function (d) { var t = function () { off[d.dataset.i] = !off[d.dataset.i]; drawFeed(); var n = el.querySelector('[data-i="' + d.dataset.i + '"]'); if (n) n.focus({ preventScroll: true }); }; d.addEventListener('click', t); d.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } }); });
    }
    $('dotres').innerHTML = med ? on.length + ' witnesses: the median feed is <b>' + f0(med) + ' PIXA per PXS</b> (' + usd(H.BIGMAC / med) + '), a debt ratio of <b>' + pc(rt(med)) + '</b>. ' + (rt(med) >= r.cut ? 'Haircut.' : rt(med) >= r.stop ? 'Creation closed, no haircut.' : 'Creation open.') : 'No witness left: no price.';
    var L = H.lag(c.feed, st.lagto, st.ramp, Math.max(168, st.ramp + 96)), ra = function (f) { return H.ratio(c.pxs, f, c.supply); }, up = st.lagto > c.feed, line = up ? r.cut : r.stop, half = Math.sqrt(c.feed * st.lagto), hit = function (k) { var p = L.filter(function (p) { return up ? p[k] >= half : p[k] <= half; })[0]; return p && p.h; }, cross = L.filter(function (p) { return up ? ra(p.med) >= line : ra(p.med) < line; })[0];
    $('lagres').innerHTML = Math.abs(st.lagto - c.feed) < 0.01 ? 'Same price: nothing happens.' : 'The official price is half way there <b>' + ((hit('med') - hit('feed')) / 24).toFixed(1) + ' days</b> after the hourly feed. ' + (up ? ra(c.feed) >= line ? 'The haircut already applies.' : cross ? 'The haircut starts after <b>' + (cross.h / 24).toFixed(1) + ' days</b>.' : 'The ratio stays under the haircut line.' : ra(c.feed) < line ? 'Creation is already open.' : cross ? 'Creation opens after <b>' + (cross.h / 24).toFixed(1) + ' days</b>.' : 'The ratio stays over ' + line + '%, creation stays closed.');
    chart($('lag'), { xs: L.map(function (p) { return p.h / 24; }), series: [{ name: 'Hourly feed', ys: L.map(function (p) { return ra(p.feed); }), c: 'var(--c2)' }, { name: 'Official price', ys: L.map(function (p) { return ra(p.med); }), c: 'var(--c1)' }], refs: [{ y: r.stop, t: 'creation ' + r.stop + '%' }, { y: r.cut, t: 'haircut ' + r.cut + '%' }], ymin: 0, yf: function (v) { return Math.round(v) + '%'; }, tf: pc, xf: function (v) { return 'day ' + v; }, tt: function (v) { return 'Day ' + v.toFixed(1); }, alt: 'Debt ratio by the hourly feed and by the official price' });
  }

  /* ---- author payouts ---- */
  slider($('posl'), { k: 'post', label: 'Reward of the post, in PXS value', min: 0, max: 1000, log: 1, sub: ratioLine });
  function drawPost() {
    var c = C(), r = R(), s = H.status(c, r), p = H.payout(st.post, s.ratio, r), old = s.ratio >= 20 ? 0 : 100;
    donut($('pod'), [{ n: 'PXP', v: p.pxp, t: f0(p.pxp * c.feed) + ' PXP', c: 'var(--c1)' }, { n: 'PXS', v: p.pxs, t: f0(p.pxs) + ' PXS', c: 'var(--c2)' }, { n: 'PIXA', v: p.pixa, t: f0(p.pixa * c.feed) + ' PIXA', c: 'var(--c3)' }], f0(st.post), 'PXS value');
    $('por').innerHTML = '<ul class="hf-list">' + row('Debt ratio', pc(s.ratio)) + row('PXS part paid in PXS', pc(s.print)) + row('Under today\'s rule', pc(old)) + row('New PXS from this post', f0(p.pxs)) + '</ul><p class="hf-res">' + (s.print >= 100 ? 'The ratio is low: the author gets PXS in full.' : s.print > 0 ? 'The ratio is between the two lines: part PXS, part PIXA.' : 'The ratio is too high: the author gets PIXA instead of PXS.') + '</p>';
    var xs = [], y1 = [], y2 = []; for (var x = 0; x <= 40; x += 0.5) { xs.push(x); y1.push(H.printRate(x, r)); y2.push(x >= 20 ? 0 : 100); }
    chart($('poc'), { xs: xs, series: [{ name: 'Hardfork 32', ys: y1, c: 'var(--c1)' }, { name: 'Today', ys: y2, c: 'var(--c2)', step: 1 }], ymin: 0, ymax: 105, yt: [0, 25, 50, 75, 100], yf: function (v) { return Math.round(v) + '%'; }, xf: function (v) { return v + '%'; }, tt: function (v) { return 'Ratio ' + v + '%'; }, h: 200, alt: 'Share paid in PXS by debt ratio' });
  }

  /* ---- everything ---- */
  var DRAW = { me: drawMe, play: drawPlay, exit: drawExit, week: drawWeek, feed: drawFeed, post: drawPost, rules: function () {} }, tabs = [].slice.call($('tabs').children), sig = '';
  function draw() {
    if (!DRAW[st.tab]) st.tab = 'me';
    var g = [st.supply, st.pxs, st.dpf, st.feed, st.worst, st.pxp, st.out, st.inn, st.start, st.stop, st.cut].join(); if (g !== sig) { if (sig || !world) { if (!sc || sig) { newWorld(); say(null); } } sig = g; }
    Object.keys(SL).forEach(function (k) { SL[k](); }); drawTop();
    tabs.forEach(function (b) { var on = b.dataset.t === st.tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; root.querySelector('[data-p="' + b.dataset.t + '"]').hidden = !on; });
    DRAW[st.tab](); PRE.forEach(function (p) { p.b.setAttribute('aria-pressed', !!p.s && p.s.feed === st.feed && p.s.worst === st.worst && ['supply', 'pxs', 'dpf', 'pxp'].every(function (k) { return st[k] === DEF[k]; })); });
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  }
  tabs.forEach(function (b, i) { b.addEventListener('click', function () { st.tab = b.dataset.t; draw(); }); b.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click(); }); });
  if (window.MESPanel) root.querySelectorAll('.hf-main .hf-sec[id]').forEach(function (s) { window.MESPanel.add(s, { bar: s.querySelector('.hf-h'), onChange: function () { setTimeout(draw, 30); } }); });
  var rw = 0, rt; if (window.ResizeObserver) new ResizeObserver(function () { var w = root.querySelector('.hf-main').clientWidth; if (Math.abs(w - rw) < 2) return; rw = w; clearTimeout(rt); rt = setTimeout(draw, 60); }).observe(root); window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(draw, 80); });
  if (window.innerWidth < 1000) $('more').open = false;
  formShape(); draw(); window.__hf32 = { st: st, draw: draw, world: function () { return world; } };
})();
