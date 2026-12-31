// MES App Installs (mes.fm/installs): pure parsing and summing, shared by the page and the Vercel function.
// This file must stay byte-identical to mes.fm/api/_installs-lib.js (cp after editing; tool_apps_src/installs-tests.js checks).
//  - iOS: App Store Connect Sales and Trends, SALES / SUMMARY / DAILY (gunzipped TSV) -> compact rows per day.
//  - Android: Google Play installs CSVs from the developer's Cloud Storage bucket (UTF-16) -> compact rows per day.
//  - buildDataset() joins both into one public dataset; summarize() sums a date range / app / platform for the page.
(function (root) {
  'use strict';
  var I = {};

  // The MES apps. ios = App Store id (null until known: rows are then matched by title), android = Play package.
  I.APPS = [
    { k: 'pct', name: 'Percentage Calculator', bundle: 'fm.mes.percentagecalculator', ios: '6809222891', android: 'fm.mes.percentagecalculator', title: /percent/i, web: '/percentagecalculator' },
    { k: 'bmi', name: 'BMI Calculator', bundle: 'fm.mes.bmicalculator', ios: '6824009307', android: 'fm.mes.bmicalculator', title: /\bbmi\b/i, web: '/bmicalculator' },
    { k: 'grade', name: 'Grade Calculator', bundle: 'fm.mes.gradecalculator', ios: '6824035179', android: 'fm.mes.gradecalculator', title: /grade/i, web: '/gradecalculator' },
    { k: 'gpa', name: 'GPA Calculator', bundle: 'fm.mes.gpacalculator', ios: '6824052607', android: 'fm.mes.gpacalculator', title: /\bgpa\b/i, web: '/gpacalculator' },
    { k: 'fit', name: 'Fitness Calculators', bundle: 'fm.mes.fitnesscalculators', ios: '6824113713', android: 'fm.mes.fitnesscalculators', title: /fitness/i, web: '/bmr-calculator' },
    { k: 'polls', name: 'Polls', bundle: 'fm.mes.polls', ios: '6833587418', android: 'fm.mes.polls', title: /poll/i, web: '/polls' },
    { k: 'timer', name: 'Timer', bundle: 'fm.mes.timer', ios: '6833587925', android: 'fm.mes.timer', title: /timer/i, web: '/timer' },
    { k: 'copytext', name: 'Copy Text', bundle: 'fm.mes.copytext', ios: '6836608312', android: 'fm.mes.copytext', title: /copy text/i, web: '/copy-text' },
    { k: 'audio', name: 'Audio Editor', bundle: 'fm.mes.audio', ios: '6837411404', android: 'fm.mes.audio', title: /audio/i, web: '/audio' },
    { k: 'dimvolume', name: 'Dim & Volume', bundle: 'fm.mes.dimvolume', ios: '6836920574', android: 'fm.mes.dimvolume', title: /dim/i, web: '/mobile-apps#dim-volume' },
    { k: 'openlimits', name: 'Open Limits', bundle: 'fm.mes.openlimits', ios: '6835241493', android: 'fm.mes.openlimits', title: /open limits/i, web: '/mobile-apps#open-limits' },
    { k: 'upscale', name: 'Upscale', bundle: 'fm.mes.upscale', ios: '6838918132', android: 'fm.mes.upscale', title: /upscale/i, web: '/upscale' },
    { k: 'ai', name: 'MES AI', bundle: 'fm.mes.ai', ios: '6838930248', android: 'fm.mes.ai', title: /mes ai/i, web: '/ai' },
    { k: 'pdf', name: 'PDF', bundle: 'fm.mes.pdf', ios: '6840862916', android: 'fm.mes.pdf', title: /\bpdf\b/i, web: '/pdf' },
    { k: 'loudness', name: 'Loudness', bundle: 'fm.mes.loudness', ios: '6841188103', android: 'fm.mes.loudness', title: /loudness/i, web: '/youtube-audio' },
    { k: 'kids', name: 'Kids', bundle: 'fm.mes.kids', ios: '6841188586', android: 'fm.mes.kids', title: /mes kids/i, web: '/kids' },
    { k: 'car', name: 'Car Sandbox', bundle: 'fm.mes.carsandbox', ios: '6841189194', android: 'fm.mes.carsandbox', title: /car sandbox/i, web: '/car-sandbox' },
    { k: 'blocks', name: 'Falling Blocks', bundle: 'fm.mes.blocks', ios: '6845909584', android: 'fm.mes.blocks', title: /falling blocks/i, web: '/blocks' },
    { k: 'storage', name: 'Storage', bundle: 'fm.mes.storage', ios: '6846637645', android: 'fm.mes.storage', title: /mes storage/i, web: '/storage' },
    { k: 'gpscamera', name: 'GPS Map Camera', bundle: 'fm.mes.gpscamera', ios: '6847478686', android: 'fm.mes.gpscamera', title: /gps map camera/i, web: '/gps-camera' },
    { k: 'bible', name: 'Bible', bundle: 'fm.mes.bible', ios: '6847975052', android: 'fm.mes.bible', title: /mes bible/i, web: '/bible' },
    { k: 'gallery', name: 'Gallery', bundle: 'fm.mes.gallery', ios: '6850480337', android: 'fm.mes.gallery', title: /mes gallery/i, web: '/gallery' },
    { k: 'scan', name: 'Scanner', bundle: 'fm.mes.scan', ios: '6846637539', android: 'fm.mes.scan', title: /mes scanner/i, web: '/scan' },
    { k: 'freekick', name: 'Free Kicks', bundle: 'fm.mes.freekick', ios: '6847472156', android: 'fm.mes.freekick', title: /free kicks/i, web: '/free-kick' },
    { k: 'brickbuilder', name: 'Brick Builder', bundle: 'fm.mes.brickbuilder', ios: '6848490759', android: 'fm.mes.brickbuilder', title: /brick builder/i, web: '/brick-builder' },
    { k: 'landsnip', name: 'Landsnip', bundle: 'fm.mes.landsnip', ios: '6851357290', android: 'fm.mes.landsnip', title: /landsnip/i, web: '/landsnip' },
    { k: 'avatar', name: 'Avatar', bundle: 'fm.mes.avatar', ios: '6851374973', android: 'fm.mes.avatar', title: /mes avatar/i, web: '/avatar' },
    { k: 'dyeburst', name: 'Bubble Burst', bundle: 'fm.mes.dyeburst', ios: '6850784010', android: 'fm.mes.dyeburst', title: /dyeburst|bubble burst/i, web: '/bubble-burst' },
    { k: 'notes', name: 'Notes', bundle: 'fm.mes.notes', ios: '6851542052', android: 'fm.mes.notes', title: /mes notes/i, web: '/notes' },
    { k: 'sheets', name: 'Sheets', bundle: 'fm.mes.sheets', ios: '6851542807', android: 'fm.mes.sheets', title: /mes sheets/i, web: '/excel' },
    { k: 'docx', name: 'Docx', bundle: 'fm.mes.docx', ios: '6851543192', android: 'fm.mes.docx', title: /mes docx/i, web: '/docx' },
    { k: 'text', name: 'Text', bundle: 'fm.mes.text', ios: '6851542766', android: 'fm.mes.text', title: /mes text/i, web: '/text' },
    { k: 'music', name: 'Music', bundle: 'fm.mes.music', ios: '6851825191', android: 'fm.mes.music', title: /mes music/i, web: '/chords' },
    { k: 'weather', name: 'Weather', bundle: 'fm.mes.weather', ios: '6851984021', android: 'fm.mes.weather', title: /mes weather/i, web: '/weather' },
    { k: 'sky', name: 'Sky', bundle: 'fm.mes.sky', ios: '6851990111', android: 'fm.mes.sky', title: /mes sky/i, web: '/moon' },
    { k: 'calendar', name: 'Calendar', bundle: 'fm.mes.calendar', ios: '6851872045', android: 'fm.mes.calendar', title: /mes calendar/i, web: '/calendar' },
    { k: 'simulators', name: 'Simulators', bundle: 'fm.mes.simulators', ios: '6851836183', android: 'fm.mes.simulators', title: /mes simulators/i, web: '/all#sim-21' },
    { k: 'tools', name: 'Tools', bundle: 'fm.mes.tools', ios: '6851988764', android: 'fm.mes.tools', title: /mes tools/i, web: '/tools' },
    { k: 'games', name: 'Games', bundle: 'fm.mes.games', ios: '6851986903', android: 'fm.mes.games', title: /mes games/i, web: '/games' },
    { k: 'math', name: 'Math', bundle: 'fm.mes.math', ios: '6851929877', android: 'fm.mes.math', title: /mes math(?! easy)/i, web: '/calculator' },
    { k: 'keys', name: 'Keys', bundle: 'fm.mes.keys', ios: '6853799125', android: 'fm.mes.keys', title: /mes keys/i, web: '/keys' },
    { k: 'typing', name: 'Typing Test', bundle: 'fm.mes.typing', ios: '6851991569', android: 'fm.mes.typing', title: /mes typing test/i, web: '/typing-test' },
    { k: 'calculators', name: 'Calculators', bundle: 'fm.mes.calculators', ios: '6851895119', android: 'fm.mes.calculators', title: /mes calculators/i, web: '/calculators' },
    { k: 'photo', name: 'Photo Editor', bundle: 'fm.mes.photo', ios: '6851834817', android: 'fm.mes.photo', title: /mes photo editor/i, web: '/photo' },
    { k: 'draw', name: 'Draw', bundle: 'fm.mes.draw', ios: '6851835165', android: 'fm.mes.draw', title: /mes draw/i, web: '/draw' },
    { k: 'video', name: 'Video Editor', bundle: 'fm.mes.video', ios: '6851840033', android: 'fm.mes.video', title: /mes video editor/i, web: '/video' },
    { k: 'converter', name: 'Converter', bundle: 'fm.mes.converter', ios: '6851990039', android: 'fm.mes.converter', title: /mes converter/i, web: '/image-converter' }
  ];
  I.appByKey = function (k) { for (var i = 0; i < I.APPS.length; i++) if (I.APPS[i].k === k) return I.APPS[i]; return null; };

  // Apple "Product Type Identifier": 1* / F1 = first download, 3* / F3 = re-download, 7* / F7 = update; in-app purchases and the rest = null.
  I.iosKind = function (pt) {
    var s = String(pt || '').trim().toUpperCase();
    if (/^(1|1F|1T|1E|1EP|1EU|F1)$/.test(s)) return 'dl';
    if (/^(3|3F|3T|F3)$/.test(s)) return 're';
    if (/^(7|7F|7T|F7)$/.test(s)) return 'up';
    return null;
  };

  I.parseTsv = function (text) {
    var lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
    if (!lines.length) return [];
    var head = lines[0].split('\t').map(function (h) { return h.trim(); });
    return lines.slice(1).map(function (l) {
      var c = l.split('\t'), o = {};
      head.forEach(function (h, i) { o[h] = c[i] == null ? '' : c[i].trim(); });
      return o;
    });
  };

  // "10/27/2026" -> "2026-10-27"
  I.usDate = function (s) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s || '').trim());
    if (!m) return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim()) ? String(s).trim() : '';
    return m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  };

  I.matchIosApp = function (row) {
    var id = String(row['Apple Identifier'] || '').trim(), title = String(row.Title || '');
    for (var i = 0; i < I.APPS.length; i++) if (I.APPS[i].ios && I.APPS[i].ios === id) return I.APPS[i].k;
    for (var j = 0; j < I.APPS.length; j++) if (I.APPS[j].title.test(title) || I.APPS[j].bundle === String(row.SKU || '').trim()) return I.APPS[j].k;
    return null;
  };

  // One day's sales report -> rows [app, kind, country, device, version, units] (only our apps, only downloads / updates / re-downloads).
  I.iosRows = function (tsv) {
    var out = [], idx = {};
    I.parseTsv(tsv).forEach(function (r) {
      var kind = I.iosKind(r['Product Type Identifier']);
      if (!kind) return;
      if (r['Parent Identifier'] && String(r['Parent Identifier']).trim()) return; // in-app items hang off a parent
      var app = I.matchIosApp(r);
      if (!app) return;
      var units = Number(String(r.Units || '0').replace(/,/g, '')) || 0;
      if (!units) return;
      var cc = String(r['Country Code'] || '').toUpperCase().slice(0, 2) || '??';
      var dev = String(r.Device || '').trim() || 'Unknown';
      var ver = String(r.Version || '').trim().slice(0, 20) || '';
      var key = [app, kind, cc, dev, ver].join('|');
      if (idx[key] != null) out[idx[key]][5] += units;
      else { idx[key] = out.length; out.push([app, kind, cc, dev, ver, units]); }
    });
    return out;
  };

  // UTF-16 (Play reports) or UTF-8 bytes -> string. Works on a Node Buffer or a Uint8Array.
  I.decodeText = function (bytes) {
    var b = bytes, n = b.length, le = true, start = 0;
    if (n >= 2 && b[0] === 0xFF && b[1] === 0xFE) { le = true; start = 2; }
    else if (n >= 2 && b[0] === 0xFE && b[1] === 0xFF) { le = false; start = 2; }
    else {
      var zeros = 0, look = Math.min(n, 400);
      for (var z = 0; z < look; z++) if (b[z] === 0) zeros++;
      if (zeros < look / 4) { // UTF-8
        if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(b).replace(/^﻿/, '');
        return Buffer.from(b).toString('utf8').replace(/^﻿/, '');
      }
      le = b[1] === 0;
    }
    var parts = [], chunk = [];
    for (var i = start; i + 1 < n; i += 2) {
      chunk.push(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
      if (chunk.length >= 8192) { parts.push(String.fromCharCode.apply(null, chunk)); chunk = []; }
    }
    if (chunk.length) parts.push(String.fromCharCode.apply(null, chunk));
    return parts.join('');
  };

  // CSV with quotes -> array of arrays.
  I.parseCsv = function (text) {
    var s = String(text || '').replace(/^﻿/, ''), rows = [], row = [], f = '', q = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(f); f = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); if (row.length > 1 || row[0] !== '') rows.push(row); }
    return rows;
  };

  // Play installs file name -> { pkg, month, dim } (dim: overview | country | device | os_version | app_version | ...)
  I.playName = function (name) {
    var m = /(?:^|\/)installs_(.+)_(\d{6})_([a-z_]+)\.csv$/.exec(String(name || ''));
    return m ? { pkg: m[1], month: m[2], dim: m[3] } : null;
  };
  var DIMCOL = { country: /^country$/i, device: /^device$/i, os_version: /android os version|os version/i, app_version: /app version/i, carrier: /carrier/i, language: /language/i };
  I.DIMKEY = { country: 'c', device: 'd', os_version: 'o', app_version: 'v' };

  // One Play installs CSV -> { daily: [[date, installs, updates, uninstalls, active]] } (overview) or { dims: [[date, key, installs, updates]] }.
  I.playParse = function (text, dim) {
    var rows = I.parseCsv(text);
    if (!rows.length) return dim === 'overview' ? { daily: [] } : { dims: [] };
    var head = rows[0].map(function (h) { return h.trim(); });
    var col = function (re) { for (var i = 0; i < head.length; i++) if (re.test(head[i])) return i; return -1; };
    var cD = col(/^date$/i);
    var cI = col(/^daily device installs$/i); if (cI < 0) cI = col(/^install events$/i);
    var cU = col(/^daily device upgrades$/i); if (cU < 0) cU = col(/^update events$/i);
    var cX = col(/^daily device uninstalls$/i); if (cX < 0) cX = col(/^uninstall events$/i);
    var cA = col(/^active device installs$/i);
    var cK = DIMCOL[dim] ? col(DIMCOL[dim]) : -1;
    var num = function (r, c) { if (c < 0) return 0; var v = Number(String(r[c] || '').replace(/,/g, '')); return isFinite(v) ? v : 0; };
    var out = dim === 'overview' ? { daily: [] } : { dims: [] };
    rows.slice(1).forEach(function (r) {
      var d = String(r[cD] || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) d = I.usDate(d);
      if (!d) return;
      if (dim === 'overview') out.daily.push([d, num(r, cI), num(r, cU), num(r, cX), cA < 0 || String(r[cA] || '').trim() === '' ? null : num(r, cA)]);
      else if (cK >= 0) {
        var k = String(r[cK] || '').trim() || 'Unknown';
        if (dim === 'country') k = k.toUpperCase();
        var a = num(r, cI), u = num(r, cU);
        if (a || u) out.dims.push([d, k.slice(0, 60), a, u]);
      }
    });
    return out;
  };

  // Play ratings overview CSV -> last "Total Average Rating" (null when none)
  I.playRating = function (text) {
    var rows = I.parseCsv(text);
    if (rows.length < 2) return null;
    var head = rows[0].map(function (h) { return h.trim(); }), c = -1;
    for (var i = 0; i < head.length; i++) if (/^total average rating$/i.test(head[i])) c = i;
    if (c < 0) return null;
    for (var j = rows.length - 1; j > 0; j--) { var v = Number(rows[j][c]); if (rows[j][c] && isFinite(v) && v > 0) return Math.round(v * 100) / 100; }
    return null;
  };

  // ios = { 'YYYY-MM-DD': iosRows }, play = { app key: { overview: [...daily], country: [...dims], ... } }
  // -> { daily: [[d, app, plat, installs, updates, redownloads, uninstalls, active]], dims: [[d, app, plat, dim, key, installs, updates]] }
  I.buildDataset = function (ios, play) {
    var daily = [], dims = [], di = {}, mi = {};
    var addD = function (d, a, p, ins, up, re, un, act) {
      var k = d + '|' + a + '|' + p;
      if (di[k] == null) { di[k] = daily.length; daily.push([d, a, p, 0, 0, 0, 0, null]); }
      var r = daily[di[k]]; r[3] += ins; r[4] += up; r[5] += re; r[6] += un;
      if (act != null) r[7] = (r[7] || 0) + act;
    };
    var addM = function (d, a, p, dim, key, ins, up) {
      if (!ins && !up) return;
      var k = d + '|' + a + '|' + p + '|' + dim + '|' + key;
      if (mi[k] == null) { mi[k] = dims.length; dims.push([d, a, p, dim, key, 0, 0]); }
      dims[mi[k]][5] += ins; dims[mi[k]][6] += up;
    };
    Object.keys(ios || {}).forEach(function (d) {
      (ios[d] || []).forEach(function (r) {
        var a = r[0], kind = r[1], n = r[5];
        addD(d, a, 'i', kind === 'dl' ? n : 0, kind === 'up' ? n : 0, kind === 're' ? n : 0, 0, null);
        var ins = kind === 'dl' || kind === 're' ? n : 0, up = kind === 'up' ? n : 0;
        addM(d, a, 'i', 'c', r[2], ins, up);
        addM(d, a, 'i', 'd', r[3], ins, up);
        if (r[4]) addM(d, a, 'i', 'v', r[4], kind === 'dl' || kind === 're' ? n : 0, up);
      });
    });
    Object.keys(play || {}).forEach(function (a) {
      var p = play[a] || {};
      (p.overview || []).forEach(function (r) { addD(r[0], a, 'a', r[1], r[2], 0, r[3], r[4]); });
      Object.keys(I.DIMKEY).forEach(function (dim) { (p[dim] || []).forEach(function (r) { addM(r[0], a, 'a', I.DIMKEY[dim], r[1], r[2], r[3]); }); });
    });
    var by = function (x, y) { return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0; };
    daily.sort(by); dims.sort(by);
    return { daily: daily, dims: dims };
  };

  // Date helpers (UTC calendar days)
  I.addDays = function (d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); };
  I.daysBetween = function (from, to) { var out = []; for (var d = from; d <= to && out.length < 4000; d = I.addDays(d, 1)) out.push(d); return out; };
  I.RANGES = { '7d': 7, '30d': 30, '90d': 90, '365d': 365, all: 0 };
  // range ending on `last` (the newest day with data). 'all' starts at the first day in the dataset.
  I.rangeDates = function (range, last, first) {
    var n = I.RANGES[range];
    if (n == null) n = 30;
    if (!last) return [];
    var from = n ? I.addDays(last, 1 - n) : (first || last);
    return I.daysBetween(from, last);
  };

  // Sum the dataset for the page. opt = { from, to, app ('' = all), plat ('' | 'i' | 'a') }.
  I.summarize = function (ds, opt) {
    opt = opt || {};
    var from = opt.from || '0000', to = opt.to || '9999', app = opt.app || '', plat = opt.plat || '';
    var keep = function (r) { return r[0] >= from && r[0] <= to && (!app || r[1] === app) && (!plat || r[2] === plat); };
    var tot = { ins: 0, iosIns: 0, andIns: 0, dl: 0, re: 0, up: 0, un: 0, active: null, activeDay: null };
    var days = {}, apps = {}, lastAct = {};
    (ds.daily || []).forEach(function (r) {
      if (!keep(r)) return;
      var ins = r[2] === 'i' ? r[3] + r[5] : r[3];
      tot.ins += ins; if (r[2] === 'i') { tot.iosIns += ins; tot.dl += r[3]; tot.re += r[5]; } else tot.andIns += ins;
      tot.up += r[4]; tot.un += r[6];
      var day = days[r[0]] || (days[r[0]] = { d: r[0], i: 0, a: 0, dl: 0, re: 0, up: 0, un: 0, byApp: {}, k: {} });
      day[r[2]] += ins; if (r[2] === 'i') { day.dl += r[3]; day.re += r[5]; } day.up += r[4]; day.un += r[6];
      day.byApp[r[1]] = (day.byApp[r[1]] || 0) + ins;
      // every kind per platform and per app, for the chart's "Show:" chooser (day.k[kind][plat or 'app:' + key])
      var kv = { ins: ins, dl: r[2] === 'i' ? r[3] : 0, re: r[2] === 'i' ? r[5] : 0, up: r[4], un: r[2] === 'a' ? r[6] : 0, act: r[2] === 'a' && r[7] != null ? r[7] : 0 };
      Object.keys(kv).forEach(function (kk) {
        if (!kv[kk]) return;
        var m = day.k[kk] || (day.k[kk] = {});
        m[r[2]] = (m[r[2]] || 0) + kv[kk]; m['app:' + r[1]] = (m['app:' + r[1]] || 0) + kv[kk];
      });
      var ap = apps[r[1]] || (apps[r[1]] = { k: r[1], iosIns: 0, andIns: 0, dl: 0, re: 0, up: 0, un: 0, active: null, iosUp: 0, andUp: 0 });
      if (r[2] === 'i') { ap.iosIns += ins; ap.dl += r[3]; ap.re += r[5]; ap.iosUp += r[4]; } else { ap.andIns += ins; ap.un += r[6]; ap.andUp += r[4]; }
      ap.up += r[4];
      if (r[2] === 'a' && r[7] != null && (!lastAct[r[1]] || r[0] >= lastAct[r[1]])) { lastAct[r[1]] = r[0]; ap.active = r[7]; }
    });
    Object.keys(apps).forEach(function (k) {
      if (apps[k].active != null) { tot.active = (tot.active || 0) + apps[k].active; if (!tot.activeDay || lastAct[k] > tot.activeDay) tot.activeDay = lastAct[k]; }
    });
    var dim = { c: {}, d: {}, o: {}, v: {} };
    (ds.dims || []).forEach(function (r) {
      if (!keep(r)) return;
      var m = dim[r[3]]; if (!m) return;
      var key = r[2] + '|' + (r[3] === 'v' ? r[1] + '|' : '') + r[4];
      var x = m[key] || (m[key] = { plat: r[2], app: r[1], key: r[4], ins: 0, up: 0 });
      x.ins += r[5]; x.up += r[6];
    });
    var list = function (m) { return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return (b.ins - a.ins) || (b.up - a.up) || (a.key < b.key ? -1 : 1); }); };
    // countries merged across platforms (with the split kept)
    var cc = {};
    list(dim.c).forEach(function (x) { var y = cc[x.key] || (cc[x.key] = { key: x.key, ins: 0, i: 0, a: 0, up: 0 }); y.ins += x.ins; y[x.plat] += x.ins; y.up += x.up; });
    return {
      totals: tot,
      days: Object.keys(days).sort().map(function (d) { return days[d]; }),
      apps: Object.keys(apps).map(function (k) { return apps[k]; }),
      countries: Object.keys(cc).map(function (k) { return cc[k]; }).sort(function (a, b) { return (b.ins - a.ins) || (b.up - a.up) || (a.key < b.key ? -1 : 1); }),
      devices: list(dim.d), os: list(dim.o), versions: list(dim.v)
    };
  };

  // What the day-by-day chart can show. plats = the platforms that report it (i = iPhone & iPad, a = Android).
  I.KINDS = [
    { k: 'ins', label: 'Installs', one: 'install', plats: 'ia', note: 'first downloads + re-downloads on iPhone and iPad, device installs on Android' },
    { k: 'dl', label: 'First downloads', one: 'first download', plats: 'i', note: 'iPhone and iPad only: an Apple account getting the app for the first time' },
    { k: 're', label: 'Re-downloads', one: 're-download', plats: 'i', note: 'iPhone and iPad only: the same Apple account installing the app again' },
    { k: 'up', label: 'Updates', one: 'update', plats: 'ia', note: 'people who already had the app getting a new version (both stores)' },
    { k: 'un', label: 'Uninstalls', one: 'uninstall', plats: 'a', note: 'Android only: Apple does not report uninstalls' },
    { k: 'act', label: 'Active devices', one: 'active device', plats: 'a', level: true, note: 'Android only: phones and tablets that have the app installed that day (a total, not new each day)' }
  ];
  I.kind = function (k) { for (var i = 0; i < I.KINDS.length; i++) if (I.KINDS[i].k === k) return I.KINDS[i]; return I.KINDS[0]; };
  // kinds that make sense with a platform filter ('' = both)
  I.kindsFor = function (plat) { return I.KINDS.filter(function (x) { return !plat || x.plats.indexOf(plat) >= 0; }); };
  // one day's number of a kind, for a platform ('i' | 'a'), an app ('app:pct') or everything ('')
  I.dayValue = function (day, kind, by) {
    var m = day && day.k && day.k[kind || 'ins'];
    if (!m) return 0;
    if (by) return m[by] || 0;
    return (m.i || 0) + (m.a || 0);
  };

  // newest / oldest day in the dataset
  I.span = function (ds) {
    var first = null, last = null;
    (ds.daily || []).forEach(function (r) { if (!first || r[0] < first) first = r[0]; if (!last || r[0] > last) last = r[0]; });
    return { first: first, last: last };
  };

  // ---- Overview: phone apps + browser extensions + desktop apps in one place. The three are counted differently (installs /
  // people who have it now / presses of our buttons / files fetched), so nothing here ever adds one kind to another.
  // ds = the installs dataset, ext = /api/ext-stats, desk = /api/desktop-stats (either may be null: not loaded).
  // opt = {from, to, last (newest phone day), app, plat, top (phone apps with a line of their own)}
  // -> {dates, phone, ext, press, file}: each {ok, now, add, since, asOf, vals: [running number per date | null], apps: [{k, name, now, add, vals}]}
  I.OV = {
    phone: { label: 'Phone app installs', one: 'install' }, ext: { label: 'Extension users', one: 'user' },
    press: { label: 'Desktop download presses', one: 'press', many: 'presses' }, file: { label: 'Desktop files fetched, bots included', one: 'file' }
  };
  I.overview = function (ds, ext, desk, opt) {
    var dates = opt.from && opt.to ? I.daysBetween(opt.from, opt.to) : [], n = dates.length, app = opt.app || '', out = { dates: dates };
    // steps = [[day, value so far]] ascending -> the value on each date (last known one), null before the first
    var level = function (steps) {
      var j = 0, cur = null;
      return dates.map(function (d) { while (j < steps.length && steps[j][0] <= d) { if (steps[j][1] != null) cur = steps[j][1]; j++; } return cur; });
    };
    var addUp = function (lists) { return dates.map(function (_, i) { var t = null; lists.forEach(function (l) { if (l.vals[i] != null) t = (t || 0) + l.vals[i]; }); return t; }); };
    // now = latest value; add = change over the dates shown (from the day before the first one when it is known, else from the first known day)
    var row = function (k, name, steps, zero) {
      steps = steps.filter(function (x) { return x[1] != null; });
      var vals = level(steps), before = null, first = null;
      steps.forEach(function (x) { if (x[0] < dates[0]) before = x[1]; if (!first) first = x[0]; });
      var last = n ? vals[n - 1] : null, base = before != null ? before : zero ? 0 : (vals.filter(function (v) { return v != null; })[0]);
      return { k: k, name: name, vals: vals, now: last, add: last == null || base == null ? null : last - base, first: first };
    };
    var kind = function (apps, o) {
      var some = apps.filter(function (a) { return a.now != null; }), sum = function (f) { return some.reduce(function (t, a) { return t + (a[f] || 0); }, 0); };
      var firsts = some.map(function (a) { return a.first; }).filter(Boolean).sort();
      return Object.assign({ ok: some.length > 0, now: some.length ? sum('now') : null, add: some.length ? sum('add') : null, since: firsts[0] || null, vals: addUp(some), apps: some.sort(function (a, b) { return b.now - a.now; }) }, o || {});
    };
    // phone installs: running total of every app from its first install, up to the newest day the stores have reported
    var by = {}, plats = { i: 0, a: 0 };
    ((ds && ds.daily) || []).forEach(function (r) {
      if ((app && r[1] !== app) || (opt.plat && r[2] !== opt.plat)) return;
      var ins = r[2] === 'i' ? r[3] + r[5] : r[3]; if (!ins || (opt.to && r[0] > opt.to)) return;
      (by[r[1]] = by[r[1]] || {})[r[0]] = (by[r[1]][r[0]] || 0) + ins; plats[r[2]] += ins;
    });
    var names = {}; ((ds && ds.apps) || []).forEach(function (a) { names[a.k] = a.name; });
    var phones = Object.keys(by).map(function (k) { var t = 0; return row(k, names[k] || k, Object.keys(by[k]).sort().map(function (d) { t += by[k][d]; return [d, t]; }), true); });
    out.phone = kind(phones, { i: plats.i, a: plats.a, asOf: opt.last || null });
    out.phone.vals = out.phone.vals.map(function (v, i) { return opt.last && dates[i] > opt.last ? null : v; });
    out.phone.apps.forEach(function (a) { a.vals = a.vals.map(function (v, i) { return opt.last && dates[i] > opt.last ? null : v; }); });
    var top = opt.top || 8;
    if (out.phone.apps.length > top + 1) {
      var rest = out.phone.apps.slice(top);
      out.phone.apps = out.phone.apps.slice(0, top).concat([{ k: '_rest', name: rest.length + ' other phone apps', vals: addUp(rest), now: rest.reduce(function (t, a) { return t + a.now; }, 0), add: rest.reduce(function (t, a) { return t + (a.add || 0); }, 0) }]);
    }
    // the iPhone / Android filter is about phones only: the other two kinds are left out then
    var mine = function (x) { return !opt.plat && (!app || x.slug === app); };
    var exts = ((ext && ext.exts) || []).filter(mine), stale = exts.map(function (x) { return x.usersDay; }).filter(Boolean).sort();
    out.ext = kind(exts.map(function (x) { return row(x.slug, x.name, (x.h || []).map(function (h) { return [h[0], h[1]]; }).concat(x.users != null && ext.generated && !x.usersDay ? [[ext.generated.slice(0, 10), x.users]] : []), false); }), { asOf: stale[0] || null });
    var dk = ((desk && desk.apps) || []).filter(mine);
    out.file = kind(dk.map(function (x) { return row(x.slug, x.name, x.h || [], false); }));
    out.press = kind(dk.filter(function (x) { return x.press; }).map(function (x) { return row(x.slug, x.name, x.press.h || [], true); }), { since: (desk && desk.pressSince) || null });
    return out;
  };

  // running numbers -> what each day added (null where the day or the one before it is not known)
  I.perDay = function (vals) { return vals.map(function (v, i) { return v == null || !i || vals[i - 1] == null ? null : v - vals[i - 1]; }); };

  if (typeof module !== 'undefined' && module.exports) module.exports = I; else root.MESInst = I;
})(this);
