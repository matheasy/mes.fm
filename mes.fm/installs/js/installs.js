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

// MES App Installs (public, mes.fm/installs): installs of the MES apps on iPhone and Android.
// Data = /api/installs (App Store Connect + Google Play, see mes.fm/api/installs.js), summed here with MESInst (lib.js).
// On 127.0.0.1 / localhost (no /api there) or with ?mock=1 the page shows the made-up /installs/data/sample.json.
(function () {
  'use strict';
  var I = window.MESInst;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML; };
  var int = function (v) { return v == null ? '–' : Math.round(v).toLocaleString(); };
  var MOCK = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
  var ST = { r: '30d', app: '', plat: '', split: 'plat', show: 'ins', hide: [], osplit: 'kind', omode: 'day', obots: false, ohide: [] };
  try { var sv = JSON.parse(localStorage.getItem('mes-installs:v1') || '{}'); if (sv && typeof sv === 'object') ST = Object.assign(ST, sv); } catch (e) {}
  if (!I.RANGES.hasOwnProperty(ST.r)) ST.r = '30d';
  if (!Array.isArray(ST.hide)) ST.hide = [];
  if (!Array.isArray(ST.ohide)) ST.ohide = [];
  var STORE = { desk: null, ext: null, done: {} };   // answers of the two sections at the bottom, for the overview
  var save = function () { try { localStorage.setItem('mes-installs:v1', JSON.stringify(ST)); } catch (e) {} };
  var DATA = null, SUM = null, PREV = null, DATES = [];
  var SHOW = { cc: 15, dev: 15, os: 15, ver: 15 };
  var SORT = {};
  // one clearly different colour per app (hues spread round the wheel, readable on light and dark); an app added later
  // without an entry gets a colour from the golden angle, so it still never matches its neighbours
  var APPC = { pct: '#2563eb', bmi: '#c026d3', grade: '#8b5cf6', gpa: '#65a30d', fit: '#f97316', polls: '#06b6d4', timer: '#eab308',
    copytext: '#e11d48', audio: '#10b981', dimvolume: '#a16207', openlimits: '#f9a8d4', screenshot: '#0ea5e9', 'read-aloud': '#7c5cfc', 'site-traffic': '#ea580c', _rest: '#8a94a3' };
  var appCol = function (k) {
    if (APPC[k]) return APPC[k];
    var i = DATA ? DATA.apps.map(function (a) { return a.k; }).indexOf(k) : 0;
    return APPC[k] = 'hsl(' + Math.round((i < 0 ? 7 : i) * 137.508 % 360) + ',62%,52%)';
  };
  var HOT = '';   // app / platform the pointer is on in the legend: the other bars fade
  var css = function (n) { return getComputedStyle($('in')).getPropertyValue(n).trim(); };

  var regionName = (function () { try { var dn = new Intl.DisplayNames([navigator.language || 'en'], { type: 'region' }); return function (c) { try { return dn.of(c) || c; } catch (e) { return c; } }; } catch (e) { return function (c) { return c; }; } })();
  var flag = function (c) { return /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65, 0x1F1E6 + c.charCodeAt(1) - 65) : '🌐'; };
  var appName = function (k) { var a = DATA && DATA.apps.filter(function (x) { return x.k === k; })[0]; return a ? a.name : k; };
  var platName = function (p) { return p === 'i' ? 'iPhone & iPad' : 'Android'; };
  var dot = function (p) { return '<span class="in-dot in-dot--' + p + '" title="' + platName(p) + '"></span>'; };

  function chips(group, attr, val) { document.querySelectorAll('#' + group + ' button[' + attr + ']').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute(attr) === val ? 'true' : 'false'); }); }
  function wire() {
    $('in-range').onclick = function (e) { var b = e.target.closest('button[data-r]'); if (!b) return; ST.r = b.dataset.r; save(); render(); };
    $('in-plat').onclick = function (e) { var b = e.target.closest('button[data-p]'); if (!b) return; ST.plat = b.dataset.p; save(); render(); };
    $('in-app').onclick = function (e) { var b = e.target.closest('button[data-a]'); if (!b) return; ST.app = b.dataset.a; save(); render(); };
    $('in-split').onclick = function (e) { var b = e.target.closest('button[data-s]'); if (!b) return; ST.split = b.dataset.s; save(); render(); };
    $('in-show').onclick = function (e) { var b = e.target.closest('button[data-k]'); if (!b) return; setShow(b.dataset.k); };
    // the tiles with a matching kind pick it too (Installs, First downloads, Updates ...)
    $('in-tiles').onclick = function (e) { var t = e.target.closest('[data-show]'); if (t) setShow(t.dataset.show); };
    $('in-tiles').onkeydown = function (e) { var t = e.target.closest('[data-show]'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setShow(t.dataset.show); } };
    $('in-omode').onclick = function (e) { var b = e.target.closest('button[data-m]'); if (!b) return; ST.omode = b.dataset.m; save(); overview(); };
    $('in-osplit').onclick = function (e) { var b = e.target.closest('button[data-o]'); if (!b) return; if (b.dataset.o === 'files') ST.obots = !ST.obots; else ST.osplit = b.dataset.o; save(); overview(); };
    document.addEventListener('in-store', function (e) { STORE[e.detail.k] = e.detail.d; STORE.done[e.detail.k] = 1; if (DATA) overview(); });
    document.addEventListener('in-theme', function () { if (DATA) drawOverview(); });
    ['cc', 'dev', 'os', 'ver'].forEach(function (k) { $('m-' + k).onclick = function () { SHOW[k] = SHOW[k] >= 1e6 ? 15 : 1e6; render(); }; });
    var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (SUM) { drawChart(); drawOverview(); } }, 120); });
    // the height grip under the chart changes its height without a window resize
    if (window.ResizeObserver) { var lastH = 0; new ResizeObserver(function () { var hh = $('in-chart').clientHeight; if (hh === lastH) return; lastH = hh; clearTimeout(t); t = setTimeout(function () { if (SUM) drawChart(); }, 80); }).observe($('in-chart')); var lastO = 0, t2; new ResizeObserver(function () { var hh = $('in-ochart').clientHeight; if (hh === lastO) return; lastO = hh; clearTimeout(t2); t2 = setTimeout(function () { if (SUM) drawOverview(); }, 80); }).observe($('in-ochart')); }
    // the chart's colours are read from CSS when it is drawn: redraw when light / dark mode changes (2026-12-13: switched after the
    // first draw, the bars kept white gaps and white grid lines on the dark page)
    if (window.MutationObserver) { var lastDk = document.body.classList.contains('dark-mode'); new MutationObserver(function () { var dk = document.body.classList.contains('dark-mode'); if (dk === lastDk) return; lastDk = dk; if (SUM) drawChart(); document.dispatchEvent(new CustomEvent('in-theme')); }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
  }

  function setShow(k) {
    if (k === ST.show) return;
    ST.show = I.kind(k).k; save(); render();
    var sec = $('in-daysec'); if (sec && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // the chosen kind, or Installs when the platform filter has no such numbers (no uninstalls on iPhone ...)
  function showKind() { var ks = I.kindsFor(ST.plat); for (var i = 0; i < ks.length; i++) if (ks[i].k === ST.show) return ks[i]; return ks[0]; }
  function showChips() {
    var cur = showKind();
    $('in-show').innerHTML = '<span class="in-lab">Show:</span>' + I.kindsFor(ST.plat).map(function (x) {
      return '<button type="button" class="tu-chip" data-k="' + x.k + '" aria-pressed="' + (x.k === cur.k) + '" title="' + esc(x.note) + '">' + esc(x.label) + '</button>';
    }).join('');
    $('in-dayh').textContent = cur.label + ' day by day';
    $('in-svg').setAttribute('aria-label', cur.label + ' per day');
    $('in-shownote').innerHTML = '<b>' + esc(cur.label) + '</b> = ' + esc(cur.note) + '.' + (cur.level ? ' The bars show the count on each day; adding days together means nothing here.' : '');
  }

  function load() {
    var url = MOCK ? '/installs/data/sample.json' : '/api/installs';
    fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      DATA = d; buildAppChips(); setupCards(); render();
    }).catch(function () {
      $('in-meta').textContent = 'The install numbers could not be loaded right now. Try again in a few minutes.';
    });
  }

  function buildAppChips() {
    var h = '<button type="button" class="tu-chip" data-a="">All apps</button>';
    DATA.apps.forEach(function (a) { h += '<button type="button" class="tu-chip" data-a="' + esc(a.k) + '"><span class="in-sw" style="background:' + appCol(a.k) + '"></span>' + esc(a.name.replace(/ Calculators?$/, '')) + '</button>'; });
    $('in-app').innerHTML = h;
    if (ST.app && !DATA.apps.some(function (a) { return a.k === ST.app; })) ST.app = '';
  }

  var STEPS = {
    ios: '<h3>iPhone numbers are not connected yet</h3><p>One-time setup (about 10 minutes), in <a href="https://appstoreconnect.apple.com/access/integrations/api" target="_blank" rel="noopener">App Store Connect → Users and Access → Integrations → App Store Connect API</a>:</p><ol>' +
      '<li>Under <b>Team Keys</b>, press <b>+</b> (Generate API Key). Name it <i>MES installs page</i>, Access <b>Sales</b> (or Finance). Generate.</li>' +
      '<li>Copy the <b>Issuer ID</b> (above the list) and the key\'s <b>Key ID</b>. Press <b>Download</b> to save the <code>AuthKey_XXXX.p8</code> file (Apple lets you download it only once: keep it safe).</li>' +
      '<li>Find your <b>vendor number</b>: <a href="https://appstoreconnect.apple.com/trends/reports" target="_blank" rel="noopener">Sales and Trends → Reports</a>, the number next to your name at the top (8 digits, starts with 8 or 9).</li>' +
      '<li>In Vercel → the <b>mes.fm</b> project → Settings → Environment Variables, add four plain project variables (Production): <code>APPSTORE_ISSUER_ID</code>, <code>APPSTORE_KEY_ID</code>, <code>APPSTORE_VENDOR_NUMBER</code> and <code>APPSTORE_PRIVATE_KEY</code> (open the .p8 file in TextEdit and paste everything, including the BEGIN / END lines).</li>' +
      '<li>Redeploy. The first load fetches every day since September; give it a minute and reload.</li></ol>',
    play: '<h3>Android numbers are not connected yet</h3><p>One-time setup (about 15 minutes):</p><ol>' +
      '<li>In <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener">Google Cloud Console → IAM → Service accounts</a> (any project, e.g. <i>mes-search-console</i>), press <b>Create service account</b>, name it <i>mes-installs</i>, no roles needed. Open it → <b>Keys → Add key → Create new key → JSON</b>. A .json file downloads.</li>' +
      '<li>In <a href="https://play.google.com/console/users-and-permissions" target="_blank" rel="noopener">Play Console → Users and permissions</a> press <b>Invite new users</b>, paste the service account\'s e-mail (…@….iam.gserviceaccount.com), and under <b>Account permissions</b> tick <b>View app information and download bulk reports (read-only)</b>. Invite. (It can take up to a day before Google lets it read the reports.)</li>' +
      '<li>Find the bucket: Play Console → <b>Download reports → Statistics</b> → press <b>Copy Cloud Storage URI</b>. It looks like <code>gs://pubsite_prod_rev_0123456789/stats/installs/</code>.</li>' +
      '<li>In Vercel → the <b>mes.fm</b> project → Settings → Environment Variables, add <code>PLAY_BUCKET</code> = that URI (the <code>gs://pubsite_prod_rev_…</code> part is enough) and <code>PLAY_SERVICE_ACCOUNT</code> = the whole contents of the .json file (open it in TextEdit, copy all).</li>' +
      '<li>Redeploy and reload this page.</li></ol>'
  };
  function setupCards() {
    var s = DATA.sources || {}, h = '';
    ['ios', 'play'].forEach(function (k) {
      var x = s[k] || {};
      if (!x.setup) h += '<div class="tu-card in-setcard">' + STEPS[k] + (x.missing && x.missing.length ? '<p class="tu-note">Missing: ' + x.missing.map(function (m) { return '<code>' + esc(m) + '</code>'; }).join(', ') + '</p>' : '') + '</div>';
      else if (x.ok === false && x.error) h += '<div class="tu-card in-setcard in-setcard--err"><h3>' + (k === 'ios' ? 'App Store Connect' : 'Google Play') + ' did not answer</h3><p>' + esc(x.error) + '</p><p class="tu-note">The numbers below may be missing the newest days. Check the keys if this stays.</p></div>';
    });
    if (h && !MOCK && !(DATA.daily || []).length) h += '<p class="tu-note"><a href="?mock=1">See the page with made-up sample numbers</a></p>';
    $('in-setup').innerHTML = h;
  }

  function render() {
    chips('in-range', 'data-r', ST.r); chips('in-plat', 'data-p', ST.plat); chips('in-app', 'data-a', ST.app); chips('in-split', 'data-s', ST.split);
    var sp = I.span(DATA);
    DATES = I.rangeDates(ST.r, sp.last, sp.first);
    var from = DATES[0], to = DATES[DATES.length - 1];
    SUM = I.summarize(DATA, { from: from, to: to, app: ST.app, plat: ST.plat });
    PREV = null;
    if (ST.r !== 'all' && from) { var n = DATES.length; var pf = I.addDays(from, -n); PREV = sp.first && sp.first <= pf ? I.summarize(DATA, { from: pf, to: I.addDays(from, -1), app: ST.app, plat: ST.plat }) : null; }
    var meta = (MOCK ? '<b class="in-sample">Sample data</b> (made up, for the local preview). ' : '');
    meta += sp.last ? 'Showing <b>' + I.addDays(from, 0) + '</b> to <b>' + to + '</b>' + (ST.app ? ' · ' + esc(appName(ST.app)) : '') + (ST.plat ? ' · ' + platName(ST.plat) : '') + '.' : 'No install numbers yet.';
    if (DATA.generated) meta += ' <span class="in-dim">Updated ' + new Date(DATA.generated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + '.</span>';
    $('in-meta').innerHTML = meta;
    playNote();
    overview(); showChips(); tiles(); drawChart(); appTable(); ccTable();
    dimTable('dev', SUM.devices, 'Device'); dimTable('os', SUM.os.filter(function (x) { return x.plat === 'a'; }), 'Android version'); dimTable('ver', SUM.versions, 'Version');
    $('in-ossec').hidden = ST.plat === 'i';
  }

  // what Google has and has not sent: its files come days late, and an app without any file is unknown, not zero
  function playNote() {
    var p = (DATA.sources || {}).play || {}, last = '', el = $('in-playnote'), none = (p.noFiles || []).filter(function (k) { return !ST.app || k === ST.app; });
    (DATA.daily || []).forEach(function (r) { if (r[2] === 'a' && r[0] > last) last = r[0]; });
    var show = !!p.setup && ST.plat !== 'i' && (none.length || last); el.hidden = !show; if (!show) return;
    el.innerHTML = '<b>Android:</b> ' + (last ? 'Google\'s newest numbers are from <b>' + last + '</b>; later installs are still missing here. ' : '') +
      (none.length ? 'Google has not sent an install file yet for ' + (none.length === 1 ? '<b>' + esc(appName(none[0])) + '</b>' : '<b>' + none.length + ' apps</b> (' + none.map(function (k) { return esc(appName(k)); }).join(', ') + ')') + ', so their Android installs are unknown, not zero.' : '');
  }

  // ---- Overview (2026-12-23): the three kinds side by side, never summed (I.overview in lib.js does the numbers)
  var OV = null;
  var day1 = function (d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''; };
  var many = function (k, n) { var o = I.OV[k]; return Math.round(n) === 1 ? o.one : o.many || o.one + 's'; };
  var KCOL = { phone: '--ov-phone', ext: '--ov-ext', press: '--ov-press', file: '--ov-file' };
  var KDASH = { phone: '', ext: '9 4', press: '3 4', file: '1 4' };
  function overview() {
    var sp = I.span(DATA), today = [STORE.desk, STORE.ext].map(function (x) { return x && x.generated ? x.generated.slice(0, 10) : ''; }).concat(sp.last || '').sort().pop();
    OV = I.overview(DATA, STORE.ext, STORE.desk, { from: DATES[0], to: today, last: sp.last, app: ST.app, plat: ST.plat });
    chips('in-omode', 'data-m', ST.omode); $('in-omnote').textContent = ST.omode === 'day' ? 'Each day has one bar per kind: what came in that day. Extension users can also fall, then the bar goes below the line. The store numbers arrive a day or two late. Bots are left out unless you switch them on: GitHub does not say which file fetches are people.' : 'Each line is a running number: how many there were up to that day.';
    chips('in-osplit', 'data-o', ST.osplit); var fb = document.querySelector('#in-osplit [data-o="files"]'); fb.setAttribute('aria-pressed', String(!!ST.obots)); fb.hidden = !OV.file.ok;
    var card = function (k, title, main, small, how) { return '<div class="in-xc" style="--xc:var(' + KCOL[k] + ')"><div class="in-xc-n">' + title + '</div>' + main + (small || '') + '<div class="in-xc-h">' + how + '</div></div>'; };
    var big = function (n, words) { return '<div class="in-xc-u"><b>' + int(n) + '</b> ' + words + '</div>'; };
    var plus = function (x, zero) { return x.add == null ? '' : '<div class="in-xc-d ' + (x.add > 0 ? 'in-up' : x.add < 0 ? 'in-dn' : 'in-dim') + '">' + (x.add ? (x.add > 0 ? '+' : '−') + int(Math.abs(x.add)) : zero) + ' since ' + esc(day1(x.since && x.since > DATES[0] ? x.since : DATES[0])) + '</div>'; };
    var none = function (t) { return '<div class="in-xc-u2 in-dim">' + t + '</div>'; };
    var off = function (k) { return ST.plat ? none('Not shown while only ' + platName(ST.plat) + ' is chosen.') : !STORE.done[k] ? none('Loading…') : !STORE[k] ? none('Could not be loaded just now.') : ''; };
    var p = OV.phone, x = OV.ext, d = OV.press, f = OV.file, h = '';
    h += card('phone', 'Phone apps', p.ok ? big(p.now, many('phone', p.now) + ' so far') + plus(p, 'No new ones') : none('No installs yet.'),
      p.ok && !ST.plat ? '<div class="in-dk-p"><span><b>' + int(p.i) + '</b> iPhone &amp; iPad</span><span><b>' + int(p.a) + '</b> Android</span></div>' : '',
      'Counted by Apple and Google: every install, re-downloads included, updates not. Up to ' + esc(day1(p.asOf)) + '.');
    h += card('ext', 'Browser extensions', x.ok ? big(x.now, many('ext', x.now) + ' now') + plus(x, 'No change') : (off('ext') || none(ST.app ? 'This app has no listed extension.' : 'No numbers yet.')), '',
      'Counted by the Chrome Web Store: browsers that have it switched on now, so it can also go down.' + (x.ok && x.asOf ? ' Last known on ' + esc(day1(x.asOf)) + '.' : ''));
    h += card('press', 'Desktop apps (Mac and Windows)', d.ok ? big(d.now, many('press', d.now) + ' of our download buttons') + '<div class="in-xc-d in-dim">counted since ' + esc(day1(d.since)) + '</div>' : (off('desk') || none(ST.app ? 'This app has no desktop version.' : 'Presses are not counted yet.')),
      f.ok ? '<div class="in-xc-u2"><b>' + int(f.now) + '</b> files fetched from GitHub, <b>bots included</b></div>' : '',
      'A press is a person clicking a download button here. Files fetched is mostly automatic programs, not people.');
    $('in-ov').innerHTML = h;
    drawOverview();
  }
  function ovSeries() {
    var kinds = ['phone', 'ext', 'press'].concat(ST.obots ? ['file'] : []), out = [];
    var tag = { phone: 'phone installs', ext: 'extension users', press: 'desktop presses', file: 'desktop files fetched' };
    kinds.forEach(function (k) {
      var x = OV[k]; if (!x.ok) return;
      if (ST.osplit === 'app') x.apps.forEach(function (a) { out.push({ id: k + ':' + a.k, kind: k, name: a.name.replace(/ Calculators?$/, '') + ' (' + tag[k] + ')', col: appCol(a.k), dash: KDASH[k], vals: a.vals, now: a.now }); });
      else out.push({ id: k, kind: k, name: I.OV[k].label, col: css(KCOL[k]), dash: '', vals: x.vals, now: x.now });
    });
    return out;
  }
  function drawOverview() {
    if (!OV) return;
    var DAY = ST.omode === 'day', ALL = ovSeries().map(function (s) { if (!DAY) return s; var v = I.perDay(s.vals).slice(1), t = null; v.forEach(function (x) { if (x != null) t = (t || 0) + x; }); return Object.assign({}, s, { vals: v, now: t }); }), D = DAY ? OV.dates.slice(1) : OV.dates, box = $('in-ochart'), svg = $('in-osvg'), tip = $('in-otip'), lg = $('in-olegend');
    var S = ALL.filter(function (s) { return ST.ohide.indexOf(s.id) < 0; });
    lg.innerHTML = ALL.map(function (s) {
      var off = ST.ohide.indexOf(s.id) >= 0;
      return '<button type="button" class="in-lg' + (off ? ' is-off' : '') + '" data-k="' + esc(s.id) + '" aria-pressed="' + !off + '"><svg width="22" height="8" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke="' + s.col + '" stroke-width="' + (DAY ? 8 : 3) + '"' + (s.dash && !DAY ? ' stroke-dasharray="' + s.dash + '"' : '') + '/></svg>' + esc(s.name) + ' <b>' + int(s.now) + '</b></button>';
    }).join('');
    lg.onclick = function (e) { var b = e.target.closest('button[data-k]'); if (!b) return; var k = b.dataset.k; ST.ohide = ST.ohide.indexOf(k) >= 0 ? ST.ohide.filter(function (y) { return y !== k; }) : ST.ohide.concat([k]); save(); drawOverview(); };
    var W = box.clientWidth || 600, H = box.clientHeight || 240, padL = 40, padR = 12, padT = 10, padB = 22, iw = W - padL - padR, ih = H - padT - padB;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var cMuted = css('--in-muted'), cLine = css('--in-line');
    if (!S.length || !D.length) { svg.innerHTML = '<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle" font-size="13" fill="' + cMuted + '">' + (ALL.length ? 'Everything is hidden: click a name below' : 'No numbers yet') + '</text>'; box.onmousemove = box.onclick = null; return; }
    // New each day: one stack of bars per kind, side by side (kinds are never added together); Running total: lines
    var max = 1, low = 0, KS = ['phone', 'ext', 'press', 'file'].filter(function (k) { return S.some(function (s) { return s.kind === k; }); }), slot = iw / D.length;
    if (DAY) D.forEach(function (d, i) { KS.forEach(function (k) { var u = 0, n = 0; S.forEach(function (s) { if (s.kind !== k) return; var v = s.vals[i] || 0; if (v > 0) u += v; else n += v; }); max = Math.max(max, u); low = Math.min(low, n); }); });
    else S.forEach(function (s) { s.vals.forEach(function (v) { if (v > max) max = v; }); });
    var top = Math.max(4, niceTop(max)), bot = low < 0 ? -Math.ceil(-low / (top / 4)) * top / 4 : 0, xi = function (i) { return DAY ? padL + (i + 0.5) * slot : padL + (D.length < 2 ? iw / 2 : i / (D.length - 1) * iw); }, y = function (v) { return padT + ih - (v - bot) / (top - bot) * ih; }, h = '';
    for (var gv = bot; gv <= top + 1e-9; gv += top / 4) { h += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(gv) + '" y2="' + y(gv) + '" stroke="' + cLine + '"/><text x="' + (padL - 6) + '" y="' + (y(gv) + 4) + '" text-anchor="end" font-size="11" fill="' + cMuted + '">' + (gv % 1 ? gv.toFixed(1) : gv.toLocaleString()) + '</text>'; }
    var every = Math.max(1, Math.ceil(D.length / Math.max(2, Math.floor(iw / 62))));
    D.forEach(function (d, i) { if (i % every === 0) h += '<text x="' + xi(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (i || DAY ? 'middle' : 'start') + '" font-size="11" fill="' + cMuted + '">' + d.slice(5) + '</text>'; });
    if (DAY) D.forEach(function (d, i) {
      var bw = Math.min(26, slot * 0.8 / KS.length), x0 = xi(i) - bw * KS.length / 2;
      KS.forEach(function (k, j) { var u = 0, n = 0; S.forEach(function (s) { var v = s.kind === k ? s.vals[i] : 0; if (!v) return; var a = v > 0 ? u : n, b = a + v; if (v > 0) u = b; else n = b;
        h += '<rect x="' + (x0 + j * bw).toFixed(1) + '" y="' + y(Math.max(a, b)).toFixed(1) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + Math.max(1, Math.abs(y(a) - y(b)) - 0.6).toFixed(1) + '" fill="' + s.col + '"/>'; }); });
    });
    else S.forEach(function (s) {
      var pts = []; s.vals.forEach(function (v, i) { if (v != null) pts.push(xi(i).toFixed(1) + ',' + y(v).toFixed(1)); });
      if (pts.length === 1) h += '<circle cx="' + pts[0].split(',')[0] + '" cy="' + pts[0].split(',')[1] + '" r="4" fill="' + s.col + '"/>';
      else if (pts.length) h += '<polyline fill="none" stroke="' + s.col + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : '') + ' points="' + pts.join(' ') + '"/>';
    });
    svg.innerHTML = h + '<line id="in-ocross" y1="' + padT + '" y2="' + (padT + ih) + '" stroke="' + cMuted + '" stroke-dasharray="3 3" visibility="hidden"/>';
    var phone = window.matchMedia && matchMedia('(max-width: 700px)').matches;
    if (phone) { if (tip.nextSibling !== box) box.parentNode.insertBefore(tip, box); tip.classList.add('in-tip--line'); tip.innerHTML = '<span class="in-tip__hint">Tap a day for its numbers</span>'; tip.style.display = 'flex'; tip.style.left = ''; }
    else { if (tip.parentNode !== box) box.appendChild(tip); tip.classList.remove('in-tip--line'); tip.style.display = 'none'; }
    var move = function (e) {
      var pt = e.touches ? e.touches[0] : e, r = box.getBoundingClientRect(), q = ((pt.clientX - r.left) / r.width * W - padL) / iw, i = Math.max(0, Math.min(D.length - 1, DAY ? Math.floor(q * D.length) : Math.round(q * (D.length - 1)))) || 0;
      var rows = S.filter(function (s) { return DAY ? s.vals[i] : s.vals[i] != null; }).sort(function (a, b) { return b.vals[i] - a.vals[i]; }), max = phone ? 8 : 14;
      var el = phone ? function (t) { return '<span>' + t + '</span>'; } : function (t) { return '<br>' + t; };
      tip.innerHTML = '<b>' + new Date(D[i] + 'T12:00:00Z').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + '</b>' + (rows.length ? rows.slice(0, max).map(function (s) { return el('<i class="in-key" style="background:' + s.col + '"></i>' + esc(s.name) + ': ' + int(s.vals[i])); }).join('') + (rows.length > max ? el('and ' + (rows.length - max) + ' more') : '') : el(DAY && S.some(function (s) { return s.vals[i] != null; }) ? 'Nothing new this day' : 'No numbers for this day yet'));
      tip.style.display = phone ? 'flex' : 'block';
      var cr = $('in-ocross'); cr.setAttribute('x1', xi(i)); cr.setAttribute('x2', xi(i)); cr.setAttribute('visibility', 'visible');
      if (phone) return;
      var px = xi(i) / W * r.width; tip.style.left = Math.max(0, px > r.width / 2 ? px - tip.offsetWidth - 14 : Math.min(r.width - tip.offsetWidth - 4, px + 14)) + 'px';
    };
    box.onmousemove = box.onclick = move; box.ontouchstart = box.ontouchmove = move;
    box.onmouseleave = function () { if (phone) return; tip.style.display = 'none'; var cr = $('in-ocross'); if (cr) cr.setAttribute('visibility', 'hidden'); };
  }

  function change(cur, prev) {
    if (prev == null || !PREV) return '';
    if (!prev) return cur ? '<small class="in-up">new</small>' : '';
    var p = (cur - prev) / prev * 100;
    return '<small class="' + (p >= 0 ? 'in-up' : 'in-dn') + '">' + (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0) + '% vs the ' + DATES.length + ' days before</small>';
  }
  // pick = the chart kind this tile stands for: the tile is then a button that shows it in the chart
  function tile(v, label, extra, title, pick) {
    var a = pick ? ' data-show="' + pick + '" role="button" tabindex="0" aria-pressed="' + (showKind().k === pick) + '"' : '';
    if (pick) title = (title ? title + '. ' : '') + 'Click to show it in the chart';
    return '<div class="tu-stat' + (pick ? ' in-pick' : '') + '"' + a + (title ? ' title="' + esc(title) + '"' : '') + '><div class="tu-stat__value">' + v + '</div><div class="tu-stat__label">' + esc(label) + '</div>' + (extra || '') + '</div>';
  }
  function tiles() {
    var t = SUM.totals, p = PREV && PREV.totals, h = '';
    h += tile(int(t.ins), 'Installs', change(t.ins, p && p.ins), '', 'ins');
    if (ST.plat !== 'a') h += tile(int(t.iosIns), 'iPhone & iPad', change(t.iosIns, p && p.iosIns));
    if (ST.plat !== 'i') h += tile(int(t.andIns), 'Android', change(t.andIns, p && p.andIns));
    if (ST.plat !== 'a') { h += tile(int(t.dl), 'First-time downloads', change(t.dl, p && p.dl), 'iPhone & iPad: an Apple account getting the app for the first time', 'dl'); h += tile(int(t.re), 'Re-downloads', change(t.re, p && p.re), 'iPhone & iPad: the same Apple account installing again', 're'); }
    h += tile(int(t.up), 'Updates', change(t.up, p && p.up), 'People who already had the app getting a new version', 'up');
    if (ST.plat !== 'i') { h += tile(int(t.un), 'Uninstalls', change(t.un, p && p.un), 'Android only', 'un'); h += tile(int(t.active), 'Active devices', t.activeDay ? '<small>Android, on ' + t.activeDay + '</small>' : '', 'Android phones and tablets with the app installed', 'act'); }
    var rs = ratingSummary();
    if (rs) h += tile(rs.v, 'Rating', '<small>' + esc(rs.note) + '</small>');
    $('in-tiles').innerHTML = h;
  }
  function ratingSummary() {
    var sum = 0, n = 0, parts = [];
    DATA.apps.forEach(function (a) {
      if (ST.app && a.k !== ST.app) return;
      if (ST.plat !== 'a' && a.ios && a.ios.rating && a.ios.ratings) { sum += a.ios.rating * a.ios.ratings; n += a.ios.ratings; }
      if (ST.plat !== 'i' && a.android && a.android.rating) parts.push(a.android.rating);
    });
    if (n) return { v: '★ ' + (sum / n).toFixed(1), note: n + ' App Store rating' + (n === 1 ? '' : 's') + (parts.length ? ' · Play ★ ' + (parts.reduce(function (x, y) { return x + y; }, 0) / parts.length).toFixed(1) : '') };
    if (parts.length) return { v: '★ ' + (parts.reduce(function (x, y) { return x + y; }, 0) / parts.length).toFixed(1), note: 'Google Play' };
    return null;
  }

  function niceTop(max) { max = max || 1; var step = Math.pow(10, Math.floor(Math.log10(max))); var m = max / step; var nice = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10]; for (var i = 0; i < nice.length; i++) if (m <= nice[i] + 1e-9) return nice[i] * step; return 10 * step; }
  function series() {
    var sk = showKind(), kind = sk.k;
    if (ST.split === 'app') {
      var keys = DATA.apps.map(function (a) { return a.k; }).filter(function (k) { return !ST.app || k === ST.app; });
      return keys.map(function (k) { return { k: k, name: appName(k), col: appCol(k), v: function (day) { return I.dayValue(day, kind, 'app:' + k); } }; });
    }
    var out = [];
    if (ST.plat !== 'a' && sk.plats.indexOf('i') >= 0) out.push({ k: 'i', name: 'iPhone & iPad', col: css('--in-ios'), v: function (day) { return I.dayValue(day, kind, 'i'); } });
    if (ST.plat !== 'i' && sk.plats.indexOf('a') >= 0) out.push({ k: 'a', name: 'Android', col: css('--in-and'), v: function (day) { return I.dayValue(day, kind, 'a'); } });
    return out;
  }
  function plural(k, n) { return k.one + (Math.round(n) === 1 ? '' : 's'); }
  // the day's other numbers (same platform / app filter) under the chosen kind's own in the tooltip
  function others(day) {
    var cur = showKind().k, by = ST.plat || '';
    return I.kindsFor(ST.plat).filter(function (x) { return x.k !== cur; }).map(function (x) {
      var v = I.dayValue(day, x.k, by); return v ? int(v) + ' ' + plural(x, v) : '';
    }).filter(Boolean);
  }
  function drawChart() {
    var svg = $('in-svg'), box = $('in-chart'), tip = $('in-tip');
    var byD = {}; SUM.days.forEach(function (x) { byD[x.d] = x; });
    var ALL = series(), SK = showKind();
    // totals in this range: the legend lists only series with installs (biggest first, with its count) and the
    // biggest series sits at the bottom of every bar, so the colours stack in the same order on every day
    ALL.forEach(function (s) { s.tot = 0; s.last = 0; DATES.forEach(function (d) { var v = s.v(byD[d]); s.tot += v; if (v) s.last = v; }); });
    ALL = ALL.filter(function (s) { return s.tot > 0; }).sort(function (a, b) { return b.tot - a.tot; });
    var S = ALL.filter(function (s) { return ST.hide.indexOf(s.k) < 0; });
    var lg = $('in-legend');
    lg.innerHTML = ALL.map(function (s) {
      var off = ST.hide.indexOf(s.k) >= 0;
      return '<button type="button" class="in-lg' + (off ? ' is-off' : '') + '" data-k="' + esc(s.k) + '" aria-pressed="' + (off ? 'false' : 'true') + '" title="' + (off ? 'Show' : 'Hide') + ' ' + esc(s.name) + ' (double-click: only this one)"><i class="in-key" style="background:' + s.col + '"></i>' + esc(s.name.replace(/ Calculators?$/, '')) + ' <b>' + int(SK.level ? s.last : s.tot) + '</b></button>';
    }).join('') + (ST.hide.length ? '<button type="button" class="in-lg in-lg--all" data-k="">Show all</button>' : '');
    lg.onclick = function (e) {
      var b = e.target.closest('button.in-lg'); if (!b) return;
      var k = b.dataset.k;
      if (!k) ST.hide = [];
      else if (ST.hide.indexOf(k) >= 0) ST.hide = ST.hide.filter(function (x) { return x !== k; });
      else if (ALL.length - ALL.filter(function (s) { return ST.hide.indexOf(s.k) >= 0; }).length > 1) ST.hide.push(k);
      save(); drawChart();
    };
    lg.ondblclick = function (e) {
      var b = e.target.closest('button.in-lg'); if (!b || !b.dataset.k) return;
      var k = b.dataset.k, only = ST.hide.length === ALL.length - 1 && ST.hide.indexOf(k) < 0;
      ST.hide = only ? [] : ALL.map(function (s) { return s.k; }).filter(function (x) { return x !== k; });
      save(); drawChart();
    };
    var hot = function (k) { HOT = k; svg.querySelectorAll('rect[data-k]').forEach(function (r) { r.style.opacity = !k || r.dataset.k === k ? '' : '0.18'; }); };
    lg.onmouseover = function (e) { var b = e.target.closest('button.in-lg'); hot(b && b.dataset.k && ST.hide.indexOf(b.dataset.k) < 0 ? b.dataset.k : ''); };
    lg.onmouseleave = function () { hot(''); };
    var W = box.clientWidth || 600, H = box.clientHeight || 220, padL = 40, padR = 8, padT = 8, padB = 22;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var cMuted = css('--in-muted'), cLine = css('--in-line'), cCard = css('--in-card') || 'transparent';
    if (!DATES.length || !ALL.length) { svg.innerHTML = '<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle" font-size="13" fill="' + cMuted + '">' + (DATES.length ? 'No ' + esc(SK.label.toLowerCase()) + ' in this range' : 'No installs yet') + '</text>'; return; }
    var max = 0; DATES.forEach(function (d) { var t = 0; S.forEach(function (s) { t += s.v(byD[d]); }); max = Math.max(max, t); });
    var top = niceTop(max), iw = W - padL - padR, ih = H - padT - padB, bw = iw / DATES.length;
    var y = function (v) { return padT + ih - v / top * ih; };
    var h = '';
    for (var g = 0; g <= 4; g++) { var gv = top * g / 4, gy = y(gv); h += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + gy + '" y2="' + gy + '" stroke="' + cLine + '"/><text x="' + (padL - 6) + '" y="' + (gy + 4) + '" text-anchor="end" font-size="11" fill="' + cMuted + '">' + (gv % 1 ? gv.toFixed(1) : gv.toLocaleString()) + '</text>'; }
    DATES.forEach(function (d, i) {
      var base = 0, bx = padL + i * bw + bw * 0.12, w = Math.max(1, bw * 0.76);
      // a thin gap between the pieces of a bar (stroke in the card colour) keeps neighbouring colours apart
      S.forEach(function (s) { var v = s.v(byD[d]); if (!v) return; h += '<rect data-k="' + esc(s.k) + '" x="' + bx.toFixed(1) + '" y="' + y(base + v).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(0.5, y(base) - y(base + v)).toFixed(1) + '" rx="' + Math.min(2, w / 4).toFixed(1) + '" fill="' + s.col + '" stroke="' + cCard + '" stroke-width="1"/>'; base += v; });
    });
    var every = Math.ceil(DATES.length / Math.max(2, Math.floor(iw / 62)));
    DATES.forEach(function (d, i) { if (i % every === 0) h += '<text x="' + (padL + i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11" fill="' + cMuted + '">' + d.slice(5) + '</text>'; });
    h += '<line id="in-cross" x1="0" x2="0" y1="' + padT + '" y2="' + (padT + ih) + '" stroke="' + cMuted + '" stroke-dasharray="3 3" visibility="hidden"/>';
    svg.innerHTML = h;
    // phones: the numbers go in a line ABOVE the chart (like /search-console), so a finger never covers the bars
    var phone = window.matchMedia && matchMedia('(max-width: 700px)').matches;
    if (phone) {
      if (tip.nextSibling !== box) box.parentNode.insertBefore(tip, box);
      tip.classList.add('in-tip--line');
      { delete tip.dataset.on; tip.innerHTML = '<span class="in-tip__hint">Tap a day for its numbers</span>'; tip.style.display = 'flex'; }
    } else if (tip.parentNode !== box) { box.appendChild(tip); tip.classList.remove('in-tip--line'); tip.style.display = 'none'; }
    var move = function (e) {
      var pt = e.touches ? e.touches[0] : e, r = box.getBoundingClientRect(), i = Math.floor((pt.clientX - r.left - padL) / (r.width - padL - padR) * DATES.length);
      if (i < 0 || i >= DATES.length) { if (!phone) tip.style.display = 'none'; return; }
      var d = DATES[i], day = byD[d], tot = 0, lines = '';
      var dl = new Date(d + 'T12:00:00Z').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      if (phone) {
        S.slice().sort(function (a, b) { return b.v(day) - a.v(day); }).forEach(function (s) { var v = s.v(day); tot += v; if (v) lines += '<span><i class="in-key" style="background:' + s.col + '"></i>' + esc(s.name) + ' ' + int(v) + '</span>'; });
        tip.innerHTML = '<b>' + dl + '</b><span>' + int(tot) + ' ' + plural(SK, tot) + '</span>' + lines + others(day).map(function (x) { return '<span>' + x + '</span>'; }).join('');
        tip.dataset.on = '1';
      } else {
        S.slice().sort(function (a, b) { return b.v(day) - a.v(day); }).forEach(function (s) { var v = s.v(day); tot += v; if (v || S.length < 4) lines += '<br><i class="in-key" style="background:' + s.col + '"></i>' + esc(s.name) + ': ' + int(v); });
        tip.innerHTML = '<b>' + dl + '</b><br>' + int(tot) + ' ' + plural(SK, tot) + lines + others(day).map(function (x) { return '<br><span class="in-dim">' + x + '</span>'; }).join('');
      }
      tip.style.display = phone ? 'flex' : 'block';
      var cr = $('in-cross'); if (cr) { var cx = padL + i * bw + bw / 2; cr.setAttribute('x1', cx); cr.setAttribute('x2', cx); cr.setAttribute('visibility', 'visible'); }
      if (phone) return;
      // beside the crosshair, flipped to its left past the middle (like /stats), never over the picked day
      var px = pt.clientX - r.left;
      tip.style.left = Math.max(0, px > r.width / 2 ? px - tip.offsetWidth - 14 : Math.min(r.width - tip.offsetWidth - 4, px + 14)) + 'px';
    };
    box.onmousemove = move; box.ontouchstart = move; box.ontouchmove = move;
    box.onmouseleave = function () { if (phone) return; tip.style.display = 'none'; var cr = $('in-cross'); if (cr) cr.setAttribute('visibility', 'hidden'); };
  }

  // sortable table: cols = [{k, label, f(row) -> html, v(row) -> sort value, cls}]
  function table(id, cols, rows, opts) {
    opts = opts || {};
    var s = SORT[id] || { k: opts.sort || cols[1].k, dir: -1 };
    var col = cols.filter(function (c) { return c.k === s.k; })[0] || cols[1];
    rows = rows.slice().sort(function (a, b) { var x = col.v(a), y = col.v(b); if (x === y) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : 1) * s.dir; });
    var lim = opts.limit || 1e9, more = $(opts.more || '');
    var h = '<thead><tr>' + cols.map(function (c) { return '<th data-k="' + c.k + '"' + (c.k === s.k ? ' class="on" aria-sort="' + (s.dir < 0 ? 'descending' : 'ascending') + '"' : '') + ' title="' + esc(c.title || 'Sort') + '">' + c.label + (c.k === s.k ? (s.dir < 0 ? ' ▾' : ' ▴') : '') + '</th>'; }).join('') + '</tr></thead><tbody>';
    if (!rows.length) h += '<tr><td class="empty" colspan="' + cols.length + '">Nothing in this range yet</td></tr>';
    // in-cell bars (column option b = colour, or function(row) -> colour, or segs(row) -> [[value, colour], ...] for a
    // stacked bar): a thin bar under the number, scaled to the column's largest value over every row (not just those shown)
    var mx = {};
    cols.forEach(function (c) { if (!c.b && !c.segs) return; var m = 0; rows.forEach(function (r) { var v = +c.v(r); if (isFinite(v) && v > m) m = v; }); mx[c.k] = m; });
    var cell = function (c, r) {
      var h = c.f(r); if (!mx[c.k]) return h;
      var v = +c.v(r); if (!isFinite(v) || v <= 0) return h;
      var segs = c.segs ? c.segs(r) : [[v, typeof c.b === 'function' ? c.b(r) : c.b]];
      return h + '<span class="in-ib" aria-hidden="true">' + segs.map(function (g) { return g[0] > 0 ? '<i style="width:' + Math.max(c.segs ? 0 : 2, Math.min(100, g[0] / mx[c.k] * 100)).toFixed(1) + '%;background:' + g[1] + '"></i>' : ''; }).join('') + '</span>';
    };
    rows.slice(0, lim).forEach(function (r) { h += '<tr>' + cols.map(function (c) { var cl = (c.cls || '') + (mx[c.k] ? ' in-bc' : ''); return '<td' + (cl.trim() ? ' class="' + cl.trim() + '"' : '') + '>' + cell(c, r) + '</td>'; }).join('') + '</tr>'; });
    h += '</tbody>';
    if (opts.foot) h += '<tfoot><tr>' + opts.foot.map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr></tfoot>';
    var t = $(id); t.innerHTML = h;
    t.querySelectorAll('th[data-k]').forEach(function (th) { th.onclick = function () { var k = th.dataset.k; var cur = SORT[id] || s; SORT[id] = { k: k, dir: cur.k === k ? -cur.dir : (k === cols[0].k ? 1 : -1) }; render(); }; });
    if (more) { more.hidden = rows.length <= 15; more.textContent = lim >= 1e6 ? 'Show fewer' : 'Show all ' + rows.length; }
    attachResizer(t);
  }

  // First column resize (same handle as /stats and /ads): drag the header's right edge (mouse / touch / pen), arrow keys
  // when focused, double-click or double-tap resets. Width per table in localStorage mes-installs:colw:<table id>.
  var lastTap = 0;
  function setColW(el, px, save) {
    var key = 'mes-installs:colw:' + el.id;
    if (px == null) {
      el.classList.remove('w-set'); el.style.removeProperty('--in-col-w');
      if (save) { try { localStorage.removeItem(key); } catch (e) {} }
      return;
    }
    var max = Math.max(130, el.parentElement.clientWidth - 80);
    var w = Math.round(Math.min(max, Math.max(70, px)));
    el.style.setProperty('--in-col-w', w + 'px'); el.classList.add('w-set');
    if (save) { try { localStorage.setItem(key, String(w)); } catch (e) {} }
  }
  function attachResizer(el) {
    var th = el.querySelector('thead th'); if (!th) return;
    if (!el.dataset.wRestored) {
      el.dataset.wRestored = '1';
      try { var saved = parseInt(localStorage.getItem('mes-installs:colw:' + el.id), 10); if (saved > 0) setColW(el, saved, false); } catch (e) {}
    }
    var h = document.createElement('span');
    h.className = 'in-resizer'; h.tabIndex = 0;
    h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical');
    h.setAttribute('aria-label', 'Resize the first column (double-click to reset)');
    h.title = 'Drag to resize this column. Double-click to reset.';
    th.appendChild(h);
    h.addEventListener('click', function (e) { e.stopPropagation(); });
    h.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); e.stopPropagation();
      setColW(el, th.getBoundingClientRect().width + (e.key === 'ArrowRight' ? 16 : -16), true);
    });
    h.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      var startX = e.clientX, startW = th.getBoundingClientRect().width;
      try { h.setPointerCapture(e.pointerId); } catch (err) {}
      document.body.classList.add('in-col-resizing'); h.classList.add('dragging');
      function move(ev) { setColW(el, startW + ev.clientX - startX, false); }
      function up(ev) {
        h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
        try { h.releasePointerCapture(ev.pointerId); } catch (err) {}
        document.body.classList.remove('in-col-resizing'); h.classList.remove('dragging');
        if (Math.abs(ev.clientX - startX) < 4) {
          var now = Date.now();
          if (now - lastTap < 400) { lastTap = 0; setColW(el, null, true); } else lastTap = now;
          return;
        }
        setColW(el, th.getBoundingClientRect().width, true);
      }
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    });
  }

  function appTable() {
    var rows = DATA.apps.filter(function (a) { return !ST.app || a.k === ST.app; }).map(function (a) {
      var s = SUM.apps.filter(function (x) { return x.k === a.k; })[0] || { iosIns: 0, andIns: 0, dl: 0, re: 0, up: 0, un: 0, active: null };
      return { a: a, s: s, tot: (ST.plat === 'a' ? 0 : s.iosIns) + (ST.plat === 'i' ? 0 : s.andIns) };
    });
    var star = function (v, n) { return v ? '★ ' + v.toFixed(1) + (n ? ' <small>(' + n + ')</small>' : '') : '<span class="in-dim">–</span>'; };
    var cols = [
      { k: 'n', label: 'App', v: function (r) { return r.a.name; }, f: function (r) { return '<span class="in-sw" style="background:' + appCol(r.a.k) + '"></span><a href="' + esc(r.a.web) + '">' + esc(r.a.name) + '</a>'; } },
      { k: 't', label: 'Installs', v: function (r) { return r.tot; }, b: function (r) { return appCol(r.a.k); }, f: function (r) { return int(r.tot); } }
    ];
    if (ST.plat !== 'a') cols.push({ k: 'i', label: 'iPhone', b: 'var(--in-ios)', v: function (r) { return r.s.iosIns; }, f: function (r) { return int(r.s.iosIns); } },
      { k: 'dl', label: 'First<small>iPhone</small>', title: 'First-time downloads', b: 'var(--in-ios)', v: function (r) { return r.s.dl; }, f: function (r) { return int(r.s.dl); } },
      { k: 're', label: 'Re-dl<small>iPhone</small>', title: 'Re-downloads', b: 'var(--in-ios)', v: function (r) { return r.s.re; }, f: function (r) { return int(r.s.re); } });
    if (ST.plat !== 'i') cols.push({ k: 'a', label: 'Android', b: 'var(--in-and)', v: function (r) { return r.s.andIns; }, f: function (r) { return int(r.s.andIns); } });
    cols.push({ k: 'u', label: 'Updates', b: 'var(--in-muted)', v: function (r) { return ST.plat === 'i' ? r.s.iosUp : ST.plat === 'a' ? r.s.andUp : r.s.up; }, f: function (r) { return int(ST.plat === 'i' ? r.s.iosUp : ST.plat === 'a' ? r.s.andUp : r.s.up); } });
    if (ST.plat !== 'i') cols.push({ k: 'x', label: 'Uninst.<small>Android</small>', title: 'Uninstalls', b: 'var(--in-bad)', v: function (r) { return r.s.un; }, f: function (r) { return int(r.s.un); } },
      { k: 'ac', label: 'Active<small>Android</small>', title: 'Devices with the app installed (latest day)', b: 'var(--in-and)', v: function (r) { return r.s.active; }, f: function (r) { return int(r.s.active); } });
    if (ST.plat !== 'a') cols.push({ k: 'ri', label: 'App Store', title: 'App Store rating (US)', v: function (r) { return r.a.ios.rating; }, f: function (r) { return star(r.a.ios.rating, r.a.ios.ratings); } });
    if (ST.plat !== 'i') cols.push({ k: 'ra', label: 'Play', title: 'Google Play rating', v: function (r) { return r.a.android.rating; }, f: function (r) { return star(r.a.android.rating); } });
    cols.push({ k: 'st', label: 'Get it', v: function (r) { return r.a.k; }, f: function (r) { return (r.a.ios.url ? '<a href="' + esc(r.a.ios.url) + '" target="_blank" rel="noopener">App Store</a>' : '') + (r.a.ios.url ? ' · ' : '') + '<a href="' + esc(r.a.android.url) + '" target="_blank" rel="noopener">Play</a>'; } });
    table('t-apps', cols, rows, { sort: 't' });
  }

  function ccTable() {
    var rows = SUM.countries;
    var cols = [
      { k: 'n', label: 'Country', v: function (r) { return regionName(r.key); }, f: function (r) { return '<span class="in-flag">' + flag(r.key) + '</span>' + esc(regionName(r.key)); } },
      { k: 't', label: 'Installs', v: function (r) { return r.ins; }, segs: function (r) { return [[r.i, 'var(--in-ios)'], [r.a, 'var(--in-and)']]; }, f: function (r) { return int(r.ins); } }
    ];
    if (ST.plat !== 'a') cols.push({ k: 'i', label: 'iPhone', b: 'var(--in-ios)', v: function (r) { return r.i; }, f: function (r) { return int(r.i); } });
    if (ST.plat !== 'i') cols.push({ k: 'a', label: 'Android', b: 'var(--in-and)', v: function (r) { return r.a; }, f: function (r) { return int(r.a); } });
    var tot = rows.reduce(function (s, r) { return s + r.ins; }, 0);
    cols.push({ k: 'p', label: 'Share', b: 'var(--in-muted)', v: function (r) { return r.ins; }, f: function (r) { return tot ? (r.ins / tot * 100).toFixed(r.ins / tot < 0.1 ? 1 : 0) + '%' : '–'; } });
    cols.push({ k: 'u', label: 'Updates', b: 'var(--in-muted)', v: function (r) { return r.up; }, f: function (r) { return int(r.up); } });
    table('t-cc', cols, rows, { sort: 't', limit: SHOW.cc, more: 'm-cc' });
  }
  function dimTable(k, rows, label) {
    var cols = [
      { k: 'n', label: label, v: function (r) { return r.key; }, f: function (r) { return (ST.plat ? '' : dot(r.plat)) + (k === 'ver' && !ST.app ? '<span class="in-dim">' + esc(appName(r.app).replace(/ Calculators?$/, '')) + '</span> ' : '') + esc(r.key); } },
      { k: 't', label: 'Installs', v: function (r) { return r.ins; }, b: function (r) { return r.plat === 'i' ? 'var(--in-ios)' : 'var(--in-and)'; }, f: function (r) { return int(r.ins); } },
      { k: 'u', label: 'Updates', b: 'var(--in-muted)', v: function (r) { return r.up; }, f: function (r) { return int(r.up); } }
    ];
    table('t-' + k, cols, rows, { sort: 't', limit: SHOW[k], more: 'm-' + k });
  }

  function panels() {
    if (!window.MESPanel) { setTimeout(panels, 60); return; }
    document.querySelectorAll('#in .in-sec').forEach(function (sec) {
      var head = sec.querySelector('.in-head'); if (!head) return;
      var bar = head.querySelector('.in-hbtns') || head.appendChild(Object.assign(document.createElement('span'), { className: 'in-hbtns' }));
      window.MESPanel.add(sec, { bar: bar, onChange: function () { carryFilters(); if (SUM && sec.id === 'in-daysec') drawChart(); if (SUM && sec.id === 'in-ovsec') drawOverview(); } });
    });
    document.addEventListener('fullscreenchange', carryFilters);
    document.addEventListener('webkitfullscreenchange', carryFilters);
  }

  /* 2026-12-04: the range / app / platform buttons go with the card while it fills the window or screen, so the range
     can be changed without leaving Fill window. The same elements move (their handlers stay); they go back on close. */
  var FHOME = null;
  function carryFilters() {
    var box = $('in-fcarry');
    if (!FHOME) FHOME = { range: $('in-range'), rangeNext: $('in-range').nextSibling, filters: document.querySelector('#in .in-filters') };
    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    var open = document.querySelector('#in .in-sec.mes-pfill') || (fs && fs.classList && fs.classList.contains('in-sec') ? fs : null);
    if (open) {
      if (!box) { box = document.createElement('div'); box.id = 'in-fcarry'; box.className = 'in-fcarry'; }
      var head = open.querySelector('.in-head');
      if (box.parentNode !== open) open.insertBefore(box, head ? head.nextSibling : open.firstChild);
      if (FHOME.range.parentNode !== box) { box.appendChild(FHOME.range); box.appendChild(FHOME.filters); }
    } else if (box) {
      FHOME.range.parentNode.removeChild(FHOME.range);
      var top = document.querySelector('#in .in-top');
      top.insertBefore(FHOME.range, top.firstChild);
      top.parentNode.insertBefore(FHOME.filters, top.nextSibling);
      box.parentNode && box.parentNode.removeChild(box);
    }
  }

  wire(); load(); panels();
})();

// Browser extensions (2026-11-28): Chrome Web Store users / rating / version per MES extension from /api/ext-stats
// (one snapshot per day kept on the server, so the chart starts the day the numbers were first saved).
// The desktop apps section (2026-12-21, /api/desktop-stats = GitHub download counts) is the same cards + chart with its own ids and card.
function inStoreSection(cfg) {
  'use strict';
  var ID = { 'in-ext': cfg.box, 'in-xchart': cfg.pre + 'chart', 'in-xsvg': cfg.pre + 'svg', 'in-xtip': cfg.pre + 'tip', 'in-xlegend': cfg.pre + 'legend', 'in-extsec': cfg.sec, 'in-xcross': cfg.pre + 'cross' };
  var $ = function (id) { return document.getElementById(ID[id] || id); };
  if (!$('in-ext')) return;
  var esc = function (s) { var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML; };
  var int = function (v) { return v == null ? '–' : Math.round(v).toLocaleString(); };
  var MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
  var COLS = ['#7048e8', '#e8590c', '#0c8599', '#c2255c', '#2f9e44', '#1971c2', '#f08c00', '#5f3dc4'];
  var DATA = null, HIDE = [];
  var css = function (n) { return getComputedStyle($('in')).getPropertyValue(n).trim(); };
  var nice = function (d) { try { return new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return d; } };
  function deskCard(x, i) {
    var row = function (n, l) { return '<span><b>' + int(n) + '</b> ' + l + '</span>'; };
    var h = '<div class="in-xc" style="--xc:' + COLS[i % COLS.length] + '"><div class="in-xc-n"><a href="/desktop-apps#' + esc(x.slug) + '">' + esc(x.name) + '</a></div>';
    if (x.press) h += '<div class="in-xc-u"><b>' + int(x.press.total) + '</b> press' + (x.press.total === 1 ? '' : 'es') + ' of our download buttons</div><div class="in-xc-d in-dim">counted since ' + esc(nice(DATA.pressSince)) + '</div>' +
      (x.press.total ? '<div class="in-dk-p">' + row(x.press.w, 'Windows') + row(x.press.m, 'Mac (Apple chip)') + row(x.press.i, 'Mac (Intel)') + '</div>' : '');
    h += '<div class="in-xc-r"><b>' + int(x.total) + '</b> file' + (x.total === 1 ? '' : 's') + ' fetched, bots included</div>';
    if (x.d7 && x.d7.n) h += '<div class="in-xc-v in-dim">+' + int(x.d7.n) + (x.d7.full ? ' in 7 days' : ' since ' + esc(nice(x.d7.since))) + '</div>';
    h += '<div class="in-dk-p">' + row(x.w, 'Windows') + row(x.m, 'Mac (Apple chip)') + row(x.i, 'Mac (Intel)') + '</div>';
    if ((x.versions || []).length > 1) h += '<div class="in-xc-v in-dim">' + x.versions.map(function (v) { return 'v' + esc(v.version) + ': ' + int(v.total); }).join(' · ') + '</div>';
    h += '<div class="in-xc-v in-dim">v' + esc(x.version) + ' · released ' + esc(nice(x.released)) + '</div>';
    return h + '</div>';
  }
  function card(x, i) {
    if (cfg.desk) return deskCard(x, i);
    var h = '<div class="in-xc" style="--xc:' + COLS[i % COLS.length] + '">';
    h += '<div class="in-xc-n"><a href="/' + esc(x.slug) + '">' + esc(x.name) + '</a></div>';
    h += '<div class="in-xc-u"><b>' + (x.users == null ? '–' : int(x.users) + (x.usersPlus ? '+' : '')) + '</b> user' + (x.users === 1 ? '' : 's') + '</div>';
    if (x.usersDay) h += '<div class="in-xc-v in-dim">last known, on ' + esc(nice(x.usersDay)) + '</div>';
    if (x.d7 && x.d7.n) h += '<div class="in-xc-d ' + (x.d7.n > 0 ? 'in-up' : 'in-dn') + '">' + (x.d7.n > 0 ? '+' : '') + int(x.d7.n) + (x.d7.full ? ' in 7 days' : ' since ' + esc(nice(x.d7.since))) + '</div>';
    else if (x.d7) h += '<div class="in-xc-d in-dim">No change in 7 days</div>';
    h += '<div class="in-xc-r">' + (x.ratings ? '<span class="in-star">★</span> ' + Number(x.rating).toFixed(1) + ' <span class="in-dim">(' + int(x.ratings) + ' rating' + (x.ratings === 1 ? '' : 's') + ')</span>' : '<span class="in-dim">No ratings yet</span>') + '</div>';
    h += '<div class="in-xc-v in-dim">' + (x.version ? 'v' + esc(x.version) : '') + (x.updated ? ' · updated ' + esc(nice(x.updated)) : '') + '</div>';
    h += '<div class="in-xc-l"><a href="' + esc(x.url) + '" target="_blank" rel="noopener">Store page ↗</a></div>';
    if (!x.ok) h += '<div class="in-xc-e">' + (x.stale ? 'Could not read the store just now: showing the last saved numbers.' : 'Could not read the store page just now.') + '</div>';
    return h + '</div>';
  }
  function render() {
    var ex = DATA.exts || [];
    if (!ex.length) { $('in-ext').innerHTML = '<p class="tu-note">' + cfg.none + '</p>'; return; }
    $('in-ext').innerHTML = (DATA.sample ? '<p class="tu-note"><span class="in-sample">Made-up sample numbers (local preview)</span></p>' : '') + '<div class="in-xgrid">' + ex.map(card).join('') + '</div>' +
      '<p class="tu-note in-dim">Checked ' + esc(new Date(DATA.generated).toLocaleString()) + '.</p>';
    draw();
  }
  document.addEventListener('in-theme', function () { if (DATA) draw(); });
  function draw() {
    var ex = (DATA.exts || []).map(function (x, i) { return { x: x, col: COLS[i % COLS.length], h: (x.h || []).filter(function (r) { return r[1] != null; }) }; }).filter(function (s) { return s.h.length; });
    var dates = {}; ex.forEach(function (s) { s.h.forEach(function (r) { dates[r[0]] = 1; }); });
    var D = Object.keys(dates).sort();
    var box = $('in-xchart'); box.hidden = D.length < 2;
    var lg = $('in-xlegend');
    if (D.length < 2) { lg.innerHTML = D.length ? '<span>The day-by-day chart appears once there are two days of numbers.</span>' : ''; return; }
    lg.innerHTML = ex.map(function (s) { return '<button type="button" class="in-lg" data-k="' + esc(s.x.slug) + '" aria-pressed="' + (HIDE.indexOf(s.x.slug) < 0) + '"' + (HIDE.indexOf(s.x.slug) >= 0 ? ' style="opacity:.45"' : '') + '><i class="in-key" style="background:' + s.col + '"></i>' + esc(s.x.name.replace(/^MES /, '')) + '</button>'; }).join('');
    lg.onclick = function (e) { var b = e.target.closest('button[data-k]'); if (!b) return; var k = b.dataset.k; HIDE = HIDE.indexOf(k) >= 0 ? HIDE.filter(function (y) { return y !== k; }) : HIDE.concat([k]); draw(); };
    var S = ex.filter(function (s) { return HIDE.indexOf(s.x.slug) < 0; });
    var svg = $('in-xsvg'), W = Math.max(280, box.clientWidth), H = box.clientHeight || 240;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var padL = 40, padR = 12, padT = 12, padB = 24, iw = W - padL - padR, ih = H - padT - padB;
    var max = 1; S.forEach(function (s) { s.h.forEach(function (r) { max = Math.max(max, r[1]); }); });
    var raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), mm = raw / mag;
    var step = Math.max(1, (mm <= 1 ? 1 : mm <= 2 ? 2 : mm <= 5 ? 5 : 10) * mag), top = step * Math.max(1, Math.ceil(max / step));
    var xi = function (d) { return padL + (D.length < 2 ? 0 : D.indexOf(d) / (D.length - 1) * iw); };
    var y = function (v) { return padT + ih - v / top * ih; };
    var cLine = css('--in-line'), cMuted = css('--in-muted'), h = '';
    for (var v = 0; v <= top + 1e-9; v += step) { h += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + cLine + '"/><text x="' + (padL - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="11" fill="' + cMuted + '">' + int(v) + '</text>'; }
    var every = Math.max(1, Math.ceil(D.length / Math.max(2, Math.floor(iw / 60))));
    D.forEach(function (d, i) { if (i % every === 0 || i === D.length - 1) h += '<text x="' + xi(d) + '" y="' + (H - 6) + '" text-anchor="' + (i === D.length - 1 ? 'end' : i === 0 ? 'start' : 'middle') + '" font-size="11" fill="' + cMuted + '">' + d.slice(5) + '</text>'; });
    S.forEach(function (s) {
      h += '<polyline fill="none" stroke="' + s.col + '" stroke-width="2.5" stroke-linejoin="round" points="' + s.h.map(function (r) { return xi(r[0]).toFixed(1) + ',' + y(r[1]).toFixed(1); }).join(' ') + '"/>';
      if (s.h.length < 40) s.h.forEach(function (r) { h += '<circle cx="' + xi(r[0]).toFixed(1) + '" cy="' + y(r[1]).toFixed(1) + '" r="2.8" fill="' + s.col + '"/>'; });
    });
    h += '<line id="' + ID['in-xcross'] + '" y1="' + padT + '" y2="' + (padT + ih) + '" stroke="' + cMuted + '" stroke-dasharray="3 3" visibility="hidden"/>';
    svg.innerHTML = h;
    var tip = $('in-xtip');
    box.onmousemove = box.onclick = function (e) {
      var r = box.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W;
      var i = Math.max(0, Math.min(D.length - 1, Math.round((px - padL) / iw * (D.length - 1)))), d = D[i];
      var lines = S.map(function (s) { var row = s.h.filter(function (q) { return q[0] === d; })[0]; return row ? '<br><i class="in-key" style="background:' + s.col + '"></i>' + esc(s.x.name.replace(/^MES /, '')) + ': ' + int(row[1]) + (row[2] ? ' · ★ ' + Number(row[3]).toFixed(1) + ' (' + row[2] + ')' : '') : ''; }).join('');
      tip.innerHTML = '<b>' + esc(nice(d)) + '</b>' + lines; tip.style.display = 'block';
      var x = xi(d) / W * r.width; tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, x + 12 > r.width - tip.offsetWidth ? x - tip.offsetWidth - 12 : x + 12)) + 'px';
      var cr = $('in-xcross'); cr.setAttribute('x1', xi(d)); cr.setAttribute('x2', xi(d)); cr.setAttribute('visibility', 'visible');
    };
    box.onmouseleave = function () { tip.style.display = 'none'; var cr = $('in-xcross'); if (cr) cr.setAttribute('visibility', 'hidden'); };
  }
  var tell = function (d) { document.dispatchEvent(new CustomEvent('in-store', { detail: { k: cfg.desk ? 'desk' : 'ext', d: d } })); };
  fetch(MOCK ? cfg.sample : cfg.api, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    if (d.apps) d.exts = d.apps;
    DATA = d; tell(d); render();
    if (window.ResizeObserver) { var t; new ResizeObserver(function () { clearTimeout(t); t = setTimeout(function () { if (DATA && !$('in-xchart').hidden) draw(); }, 120); }).observe($('in-extsec')); }
  }).catch(function () { if (!DATA) tell(null); $('in-ext').innerHTML = '<p class="tu-note">' + cfg.err + '</p>'; });
}
inStoreSection({ desk: true, box: 'in-desk', pre: 'in-d', sec: 'in-desksec', api: '/api/desktop-stats', sample: '/installs/data/desktop-sample.json', none: 'No desktop app numbers yet.', err: 'Could not load the desktop download numbers just now.' });
inStoreSection({ box: 'in-ext', pre: 'in-x', sec: 'in-extsec', api: '/api/ext-stats', sample: '/installs/data/ext-sample.json', none: 'No MES extension is listed in the Chrome Web Store yet.', err: 'Could not load the extension numbers just now.' });
