/* MES Maps: building footprints when zoomed into a city (2026-12-01).
   Sources (both read straight from the browser, CORS-open, no key):
   - "ovt": Overture Maps buildings PMTiles (OpenStreetMap + Google Open Buildings + Microsoft + others merged,
     ODbL; Google's footprints CC BY 4.0 / ODbL). The release folder changes monthly, so the file is found from
     Overture's STAC catalog ("latest"). Overture says its tiles are "for data inspection", so own hosting may come later.
   - "osm": OpenFreeMap vector tiles (OpenMapTiles schema, layer "building", OpenStreetMap only, free incl. commercial use).
   Pure parts (PMTiles header / directories / tile ids, vector-tile decoding, tile maths) are node-testable:
   tool_apps_src/maps-tests.js. The layer itself (fetch, cache, draw) needs a browser (Path2D, fetch). */
(function (root) {
  "use strict";
  var B = {};
  var D2R = Math.PI / 180;

  /* ---------- tile maths (web mercator slippy tiles) ---------- */
  B.lon2x = function (lon, z) { return (lon + 180) / 360 * Math.pow(2, z); };
  B.lat2y = function (lat, z) { var s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * D2R); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * Math.pow(2, z); };
  B.x2lon = function (x, z) { return x / Math.pow(2, z) * 360 - 180; };
  B.y2lat = function (y, z) { var n = Math.PI * (1 - 2 * y / Math.pow(2, z)); return Math.atan(Math.sinh(n)) / D2R; };
  // slippy zoom level whose 256 px tiles have this many metres per pixel at this latitude
  B.zoomFor = function (mpp, lat) { return Math.log(40075016.686 * Math.cos(lat * D2R) / (256 * mpp)) / Math.LN2; };
  // which tile zoom to load for a view zoom: null = too far out for buildings
  B.MINZ = 13;
  B.tileZoom = function (vz) { return vz < B.MINZ ? null : vz < 13.6 ? 13 : 14; };
  // tiles covering a lon/lat box [w, s, e, n] (no wrap across the antimeridian: the box is split by the caller)
  B.tileRange = function (bb, z) {
    var n = Math.pow(2, z);
    var x0 = Math.max(0, Math.floor(B.lon2x(bb[0], z))), x1 = Math.min(n - 1, Math.floor(B.lon2x(bb[2], z)));
    var y0 = Math.max(0, Math.floor(B.lat2y(bb[3], z))), y1 = Math.min(n - 1, Math.floor(B.lat2y(bb[1], z)));
    return {z: z, x0: x0, x1: x1, y0: y0, y1: y1, n: Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1)};
  };

  /* ---------- PMTiles v3 (https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md) ---------- */
  function u64(dv, o) { return dv.getUint32(o + 4, true) * 4294967296 + dv.getUint32(o, true); }
  B.pmHeader = function (buf) {
    var u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (String.fromCharCode.apply(null, u.subarray(0, 7)) !== "PMTiles") throw new Error("not a PMTiles file");
    if (u[7] !== 3) throw new Error("PMTiles version " + u[7] + " not supported");
    return {rootOff: u64(dv, 8), rootLen: u64(dv, 16), metaOff: u64(dv, 24), metaLen: u64(dv, 32), leafOff: u64(dv, 40), leafLen: u64(dv, 48),
      dataOff: u64(dv, 56), dataLen: u64(dv, 64), clustered: u[96] === 1, icomp: u[97], tcomp: u[98], ttype: u[99], minz: u[100], maxz: u[101]};
  };
  // varint reader over a Uint8Array; returns plain numbers (exact up to 2^53)
  function Reader(u) { this.u = u; this.p = 0; }
  Reader.prototype.v = function () {
    var u = this.u, r = 0, m = 1, b;
    do { b = u[this.p++]; r += (b & 0x7f) * m; m *= 128; } while (b & 0x80 && this.p <= u.length);
    return r;
  };
  B.pmDir = function (bytes) {
    var rd = new Reader(new Uint8Array(bytes)), n = rd.v(), e = new Array(n), i, last = 0;
    for (i = 0; i < n; i++) { last += rd.v(); e[i] = {id: last, run: 0, len: 0, off: 0}; }
    for (i = 0; i < n; i++) e[i].run = rd.v();
    for (i = 0; i < n; i++) e[i].len = rd.v();
    for (i = 0; i < n; i++) { var v = rd.v(); e[i].off = (v === 0 && i > 0) ? e[i - 1].off + e[i - 1].len : v - 1; }
    return e;
  };
  // tile id = number of tiles in all lower zooms + Hilbert index inside zoom z
  B.pmTileId = function (z, x, y) {
    var acc = (Math.pow(4, z) - 1) / 3, d = 0, s = Math.pow(2, z - 1), rx, ry, t;
    while (s >= 1) {
      rx = (x & s) ? 1 : 0; ry = (y & s) ? 1 : 0;
      d += s * s * ((3 * rx) ^ ry);
      if (ry === 0) { if (rx === 1) { x = s - 1 - (x % s); y = s - 1 - (y % s); } t = x; x = y; y = t; }
      s /= 2;
    }
    return acc + d;
  };
  // entry for a tile id: {tile: entry} | {leaf: entry} | null
  B.pmFind = function (entries, id) {
    var lo = 0, hi = entries.length - 1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1, c = id - entries[m].id;
      if (c > 0) lo = m + 1; else if (c < 0) hi = m - 1; else return entries[m].run > 0 ? {tile: entries[m]} : {leaf: entries[m]};
    }
    if (hi >= 0) { var e = entries[hi]; if (e.run === 0) return {leaf: e}; if (id - e.id < e.run) return {tile: e}; }
    return null;
  };

  /* ---------- Mapbox Vector Tile (protobuf) decoding: one layer, polygons only ---------- */
  function Pbf(u) { this.u = u; this.p = 0; this.end = u.length; }
  Pbf.prototype.v = Reader.prototype.v;
  Pbf.prototype.skip = function (wt) {
    if (wt === 0) this.v(); else if (wt === 1) this.p += 8; else if (wt === 2) { var l = this.v(); this.p += l; } else if (wt === 5) this.p += 4;
    else throw new Error("bad wire type " + wt);
  };
  function str(u, a, b) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(u.subarray(a, b));
    return Buffer.from(u.subarray(a, b)).toString("utf8");
  }
  function zz(n) { return (n % 2) ? -(n + 1) / 2 : n / 2; }
  function readValue(pb, end) {
    var val = null, dv = new DataView(pb.u.buffer, pb.u.byteOffset, pb.u.byteLength);
    while (pb.p < end) {
      var tag = pb.v(), f = Math.floor(tag / 8), wt = tag & 7;
      if (f === 1) { var l = pb.v(); val = str(pb.u, pb.p, pb.p + l); pb.p += l; }
      else if (f === 2) { val = dv.getFloat32(pb.p, true); pb.p += 4; }
      else if (f === 3) { val = dv.getFloat64(pb.p, true); pb.p += 8; }
      else if (f === 4 || f === 5) val = pb.v();
      else if (f === 6) val = zz(pb.v());
      else if (f === 7) val = !!pb.v();
      else pb.skip(wt);
    }
    return val;
  }
  // geometry commands -> rings [[x,y,x,y,...], ...] in tile units
  B.mvtRings = function (cmds) {
    var rings = [], cur = null, x = 0, y = 0, i = 0;
    while (i < cmds.length) {
      var c = cmds[i++], id = c & 7, cnt = c >> 3;
      if (id === 1 || id === 2) {
        for (var k = 0; k < cnt; k++) {
          x += zz(cmds[i++]); y += zz(cmds[i++]);
          if (id === 1) { cur = [x, y]; rings.push(cur); } else if (cur) cur.push(x, y);
        }
      } else if (id !== 7) break;
    }
    return rings;
  };
  // decode the named layer; keep only polygon features and the wanted property keys
  B.mvtLayer = function (buf, name, want) {
    var u = new Uint8Array(buf), pb = new Pbf(u), out = null;
    while (pb.p < pb.end) {
      var tag = pb.v();
      if (tag === 26) { // field 3 (layers), length-delimited
        var len = pb.v(), end = pb.p + len, L = parseLayer(pb, end, name, want);
        pb.p = end; if (L) { out = L; break; }
      } else pb.skip(tag & 7);
    }
    return out || {extent: 4096, feats: []};
  };
  /* decode several layers at once, points and lines too: want = {layer: [property keys]} -> {layer: {extent, feats: [{type 1 point / 2 line / 3 polygon, rings, p}]}} */
  B.mvtLayers = function (buf, want) {
    var u = new Uint8Array(buf), pb = new Pbf(u), out = {};
    while (pb.p < pb.end) {
      var tag = pb.v();
      if (tag === 26) { var len = pb.v(), end = pb.p + len, L = parseLayer(pb, end, null, null, want); pb.p = end; if (L) out[L.name] = L; }
      else pb.skip(tag & 7);
    }
    return out;
  };
  function parseLayer(pb, end, name, want, many) {
    var start = pb.p, lname = null, extent = 4096, keys = [], vals = [], featPos = [];
    while (pb.p < end) {
      var tag = pb.v(), f = Math.floor(tag / 8), wt = tag & 7;
      if (f === 1) { var l = pb.v(); lname = str(pb.u, pb.p, pb.p + l); pb.p += l; if (many) { if (!Object.prototype.hasOwnProperty.call(many, lname)) return null; name = lname; want = many[lname]; } else if (lname !== name) return null; }
      else if (f === 2) { var fl = pb.v(); featPos.push([pb.p, pb.p + fl]); pb.p += fl; }
      else if (f === 3) { var kl = pb.v(); keys.push(str(pb.u, pb.p, pb.p + kl)); pb.p += kl; }
      else if (f === 4) { var vl = pb.v(), ve = pb.p + vl; vals.push(readValue(pb, ve)); pb.p = ve; }
      else if (f === 5) extent = pb.v();
      else pb.skip(wt);
    }
    if (lname !== name) return null;
    var wantIdx = {}; (want || []).forEach(function (k) { var i = keys.indexOf(k); if (i >= 0) wantIdx[i] = k; });
    var feats = [];
    featPos.forEach(function (fp) {
      pb.p = fp[0]; var type = 0, geom = null, props = {};
      while (pb.p < fp[1]) {
        var tag = pb.v(), f = Math.floor(tag / 8), wt = tag & 7;
        if (f === 3) type = pb.v();
        else if (f === 2) { var tl = pb.v(), te = pb.p + tl; while (pb.p < te) { var ki = pb.v(), vi = pb.v(); if (wantIdx[ki]) props[wantIdx[ki]] = vals[vi]; } }
        else if (f === 4) { var gl = pb.v(), ge = pb.p + gl; geom = []; while (pb.p < ge) geom.push(pb.v()); }
        else pb.skip(wt);
      }
      if ((many || type === 3) && geom) feats.push(many ? {type: type, rings: B.mvtRings(geom), p: props} : {rings: B.mvtRings(geom), p: props});
    });
    void start;
    return {name: lname, extent: extent, feats: feats};
  }

  /* ---------- sources, colours ---------- */
  B.SOURCES = {
    ovt: {n: "Overture Maps (OpenStreetMap + Google + Microsoft)", layer: "building", maxz: 14, want: ["@geometry_source", "height", "num_floors"],
      credit: "Buildings: © OpenStreetMap contributors, © Overture Maps Foundation (incl. Google Open Buildings CC BY 4.0, Microsoft ODbL)"},
    osm: {n: "OpenStreetMap only (OpenFreeMap)", layer: "building", maxz: 14, want: ["render_height"],
      credit: "Buildings: © OpenStreetMap contributors, tiles OpenFreeMap"}
  };
  B.STAC = "https://stac.overturemaps.org/catalog.json";
  B.OVT_URL = function (rel) { return "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/" + rel + "/buildings.pmtiles"; };
  B.OFM = "https://tiles.openfreemap.org/planet";
  // where an outline came from -> group (Overture "@geometry_source")
  B.srcGroup = function (s) {
    s = String(s || "").toLowerCase();
    if (!s || s.indexOf("openstreetmap") >= 0 || s === "osm") return "osm";
    if (s.indexOf("google") >= 0) return "google";
    if (s.indexOf("microsoft") >= 0) return "ms";
    return "other";
  };
  B.SRC_LAB = {osm: "OpenStreetMap", google: "Google Open Buildings", ms: "Microsoft", other: "Other sources"};
  B.SRC_COL = {osm: ["#8a7a6a", "#c9b9a6"], google: ["#2f74c0", "#6fb0f0"], ms: ["#2f9e44", "#69db7c"], other: ["#a05ac0", "#d0a0ec"]};
  // height in metres (or floors x 3.2) -> band 0..4
  B.H_EDGES = [6, 12, 24, 50];
  B.H_LAB = ["under 6 m", "6-12 m", "12-24 m", "24-50 m", "50 m+"];
  B.H_COL = [["#9a8f84", "#cfc4b6"], ["#b7834f", "#e0b27e"], ["#c85a3c", "#f08a62"], ["#a3305a", "#e86a9a"], ["#5b2a86", "#b48ae6"]];
  B.heightOf = function (p) { var h = +(p.height || p.render_height || 0); if (!h && p.num_floors) h = p.num_floors * 3.2; return h > 0 ? h : 0; };
  B.hBand = function (h) { var i = 0; while (i < B.H_EDGES.length && h >= B.H_EDGES[i]) i++; return i; };
  B.groupOf = function (p, mode) {
    if (mode === "height") return "h" + B.hBand(B.heightOf(p));
    if (mode === "source") return B.srcGroup(p["@geometry_source"]);
    return "one";
  };

  /* ---------- the layer (browser) ---------- */
  function gunzip(buf) {
    var u = new Uint8Array(buf);
    if (!(u[0] === 0x1f && u[1] === 0x8b)) return Promise.resolve(buf);
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot unzip map tiles"));
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  B.gunzip = gunzip;
  function range(url, off, len) {
    return fetch(url, {headers: {Range: "bytes=" + off + "-" + (off + len - 1)}}).then(function (r) {
      if (!(r.status === 206 || r.status === 200)) throw new Error("HTTP " + r.status);
      return r.arrayBuffer().then(function (b) { return r.status === 200 ? b.slice(off, off + len) : b; });
    });
  }

  /* one PMTiles file on a CORS-open server: get(z, x, y) -> Promise(unzipped tile bytes | null) */
  B.pmtiles = function (url) {
    var h = null, root = null, leafs = new Map();
    var ready = range(url, 0, 16384).then(function (b) {
      h = B.pmHeader(b);
      var rootP = h.rootOff + h.rootLen <= 16384 ? Promise.resolve(b.slice(h.rootOff, h.rootOff + h.rootLen)) : range(url, h.rootOff, h.rootLen);
      return rootP.then(gunzip).then(function (d) { root = B.pmDir(d); return h; });
    });
    function leaf(e) {
      var k = e.off;
      if (leafs.has(k)) return leafs.get(k);
      var p = range(url, h.leafOff + e.off, e.len).then(gunzip).then(B.pmDir);
      leafs.set(k, p); p.catch(function () { leafs.delete(k); });
      if (leafs.size > 60) leafs.delete(leafs.keys().next().value);
      return p;
    }
    return {url: url, ready: ready, get: function (z, x, y) {
      return ready.then(function () {
        var id = B.pmTileId(z, x, y);
        function look(entries, depth) {
          var f = B.pmFind(entries, id);
          if (!f) return null;
          if (f.tile) return range(url, h.dataOff + f.tile.off, f.tile.len).then(gunzip);
          if (depth > 3) return null;
          return leaf(f.leaf).then(function (d) { return look(d, depth + 1); });
        }
        return look(root, 0);
      });
    }};
  };
  // newest Overture release (they keep only the last two), asked once per page
  var relP = null;
  B.release = function () {
    if (!relP) { relP = fetch(B.STAC).then(function (r) { return r.json(); }).then(function (c) { return c.latest; }); relP.catch(function () { relP = null; }); }
    return relP;
  };

  /* opt: {onTile(), onError(msg, src)} ; returns {draw, setSource, stats, ...} */
  B.layer = function (opt) {
    var cache = new Map(), queue = [], inflight = 0, MAXF = 6, MAXC = 220;
    var src = "ovt", pm = null, pmP = null, ofmP = null;
    var stats = {n: 0, groups: {}, tiles: 0, loading: 0, z: null, why: ""};
    function key(z, x, y) { return src + "/" + z + "/" + x + "/" + y; }
    function ovt() {
      if (pmP) return pmP;
      pmP = B.release().then(function (rel) {
        var f = B.pmtiles(B.OVT_URL(rel));
        return f.ready.then(function () { pm = {file: f, rel: rel}; return pm; });
      });
      pmP.catch(function () { pmP = null; });
      return pmP;
    }
    function ofm() {
      if (ofmP) return ofmP;
      ofmP = fetch(B.OFM).then(function (r) { return r.json(); }).then(function (tj) { return tj.tiles[0]; });
      ofmP.catch(function () { ofmP = null; });
      return ofmP;
    }
    function ovtTile(z, x, y) { return ovt().then(function (o) { return o.file.get(z, x, y); }); }
    function osmTile(z, x, y) {
      return ofm().then(function (tpl) {
        return fetch(tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y)).then(function (r) {
          if (r.status === 204 || r.status === 404) return null;
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.arrayBuffer().then(gunzip);
        });
      });
    }
    function build(t, buf) {
      var s = B.SOURCES[t.src], L = buf ? B.mvtLayer(buf, s.layer, s.want) : {extent: 4096, feats: []};
      t.ext = L.extent; t.feats = L.feats; t.st = "ok"; t.paths = null; t.mode = null;
    }
    function pump() {
      while (inflight < MAXF && queue.length) {
        var t = queue.shift();
        if (t.st !== "want") continue;
        t.st = "load"; inflight++;
        (function (t) {
          var p = t.src === "ovt" ? ovtTile(t.z, t.x, t.y) : osmTile(t.z, t.x, t.y);
          p.then(function (buf) { build(t, buf); }, function (e) {
            t.st = "err"; t.err = String(e && e.message || e);
            if (t.src === "ovt" && !pm && opt.onError) opt.onError("Overture's building tiles could not load (" + t.err + ").", "ovt");
          }).then(function () { inflight--; pump(); if (opt.onTile) opt.onTile(); });
        })(t);
      }
    }
    function want(list) {
      var ks = {};
      list.forEach(function (c) {
        var k = key(c.z, c.x, c.y); ks[k] = 1;
        var t = cache.get(k);
        if (t) { cache.delete(k); cache.set(k, t); if (t.st === "err" && Date.now() - (t.at || 0) > 15000) { t.st = "want"; t.at = Date.now(); queue.push(t); } return; }
        t = {src: src, z: c.z, x: c.x, y: c.y, st: "want", d: c.d, at: Date.now()};
        cache.set(k, t); queue.push(t);
      });
      queue = queue.filter(function (t) { return ks[key(t.z, t.x, t.y)] && t.src === src; });
      queue.sort(function (a, b) { return a.d - b.d; });
      while (cache.size > MAXC) { var old = cache.keys().next().value, ot = cache.get(old); if (ks[old] || ot.st === "load") break; cache.delete(old); }
      pump();
    }
    function pathsFor(t, mode) {
      if (t.paths && t.mode === mode) return t.paths;
      var ps = {}, cnt = {};
      t.feats.forEach(function (f) {
        var gk = B.groupOf(f.p, mode), p = ps[gk] || (ps[gk] = new Path2D());
        cnt[gk] = (cnt[gk] || 0) + 1;
        f.rings.forEach(function (r) { p.moveTo(r[0], r[1]); for (var i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); });
      });
      t.paths = ps; t.cnt = cnt; t.mode = mode;
      return ps;
    }
    function colour(gk, dark) {
      var c = gk === "one" ? ["#7d6e60", "#cbbba8"] : gk.charAt(0) === "h" ? B.H_COL[+gk.slice(1)] : B.SRC_COL[gk];
      return (c || ["#888", "#bbb"])[dark ? 1 : 0];
    }
    /* v = {g (2d ctx), proj, W, H, DPR, dark, mode, ok(lonlat) visibility test, mpp, lat, bbs: [[w,s,e,n],...]} */
    function draw(v) {
      stats = {n: 0, groups: {}, tiles: 0, loading: 0, z: null, why: ""};
      var vz = B.zoomFor(v.mpp, v.lat), tz = B.tileZoom(vz);
      stats.vz = vz;
      if (tz == null) { stats.why = "far"; return stats; }
      stats.z = tz;
      var list = [], cx = 0, cy = 0;
      v.bbs.forEach(function (bb) {
        var r = B.tileRange(bb, tz);
        for (var x = r.x0; x <= r.x1; x++) for (var y = r.y0; y <= r.y1; y++) list.push({z: tz, x: x, y: y});
      });
      if (list.length > (v.maxTiles || 48)) { stats.why = "many"; return stats; }
      var n = Math.pow(2, tz), c0 = v.center;
      if (c0) { cx = B.lon2x(c0[0], tz); cy = B.lat2y(c0[1], tz); }
      list.forEach(function (c) { c.d = Math.hypot(c.x + 0.5 - cx, c.y + 0.5 - cy); });
      want(list);
      var g = v.g, P = v.proj;
      list.forEach(function (c) {
        var t = cache.get(key(c.z, c.x, c.y));
        if (!t || t.st !== "ok") { if (t && (t.st === "load" || t.st === "want")) stats.loading++; return; }
        stats.tiles++;
        if (!t.feats.length) return;
        var lonA = B.x2lon(c.x, tz), lonB = B.x2lon(c.x + 1, tz), latA = B.y2lat(c.y, tz), latB = B.y2lat(c.y + 1, tz);
        var mid = [(lonA + lonB) / 2, (latA + latB) / 2];
        if (v.ok && !v.ok(mid)) return;
        var p0 = P([lonA, latA]), p1 = P([lonB, latA]), p2 = P([lonA, latB]);
        if (!p0 || !p1 || !p2 || !isFinite(p0[0] + p1[0] + p2[0] + p0[1] + p1[1] + p2[1])) return;
        var e = t.ext, a = (p1[0] - p0[0]) / e, b = (p1[1] - p0[1]) / e, cc = (p2[0] - p0[0]) / e, d = (p2[1] - p0[1]) / e;
        var k = v.DPR, ps = pathsFor(t, v.mode), sc = Math.sqrt(Math.abs(a * d - b * cc)) || 1e-9;
        g.setTransform(k * a, k * b, k * cc, k * d, k * p0[0], k * p0[1]);
        for (var gk in ps) {
          g.fillStyle = colour(gk, v.dark); g.fill(ps[gk]);
          stats.groups[gk] = (stats.groups[gk] || 0) + t.cnt[gk]; stats.n += t.cnt[gk];
          if (sc * e > 900) { g.lineWidth = 0.6 / sc; g.strokeStyle = v.dark ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.6)"; g.stroke(ps[gk]); }
        }
      });
      g.setTransform(v.DPR, 0, 0, v.DPR, 0, 0);
      void n;
      return stats;
    }
    return {
      draw: draw,
      source: function () { return src; },
      setSource: function (s) { if (B.SOURCES[s] && s !== src) { src = s; queue = []; } },
      stats: function () { return stats; },
      release: function () { return pm ? pm.rel : null; },
      _cache: cache
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = B;
  else root.MESBld = B;
})(this);
