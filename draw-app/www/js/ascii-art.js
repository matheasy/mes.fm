/* MESAscii: turn a picture (canvas, image, video frame, ImageData) into ASCII art.
   Shared by the Photo Editor, Video Editor, Car Sandbox and the ASCII Camera page.

   MESAscii.grid(src, opt)  -> {cols, rows, chars: string[], rgb: Uint8ClampedArray (3 per cell), lum: Float32Array}
   MESAscii.draw(ctx, g, opt) -> draws a grid onto a 2D context (any size)
   MESAscii.render(src, out, opt) -> grid + draw in one step (out = canvas or 2D context)
   MESAscii.text(g)          -> plain text (rows joined by \n)
   MESAscii.html(g, opt)     -> coloured <pre> HTML (escaped)

   opt: cols (number of characters across, default 100), aspect (cell height / width, default 2),
        set ("standard" | "detailed" | "blocks" | "binary" | "dots" | custom string, dark to light),
        invert (bool: swap dark/light), contrast (0.5..3, default 1), gamma (0.3..3, default 1),
        color ("mono" | "color" | "green" | "amber"), fg / bg (CSS colours for mono),
        font (CSS family, default monospace), scanlines (bool, CRT look), glow (0..1).
   Works in node too (grid / text / html need only ImageData-like {width, height, data}). */
(function (root) {
  "use strict";
  var SETS = {
    standard: " .:-=+*#%@",
    detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    blocks: " ░▒▓█",
    binary: " 01",
    dots: " ·•●",
    simple: " .oO@"
  };
  function setOf(s) {
    if (!s) return SETS.standard;
    if (SETS[s]) return SETS[s];
    return String(s).length >= 2 ? String(s) : SETS.standard;
  }
  var _cv = null;
  function boxResample(src, cols, rows) {
    // area average of an ImageData-like {width, height, data}, no canvas needed (node too)
    var W = src.width, H = src.height, s = src.data, out = new Uint8ClampedArray(cols * rows * 4);
    for (var y = 0; y < rows; y++) {
      var y0 = Math.floor(y * H / rows), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / rows));
      for (var x = 0; x < cols; x++) {
        var x0 = Math.floor(x * W / cols), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / cols));
        var r = 0, g = 0, b = 0, a = 0, n = 0;
        for (var yy = y0; yy < y1; yy++) for (var xx = x0; xx < x1; xx++) {
          var p = (yy * W + xx) * 4; r += s[p]; g += s[p + 1]; b += s[p + 2]; a += s[p + 3]; n++;
        }
        var o = (y * cols + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
      }
    }
    return { width: cols, height: rows, data: out };
  }
  function sample(src, cols, rows) {
    // ImageData-like already at the right size
    if (src && src.data && src.width === cols && src.height === rows) return src;
    if (src && src.data) return boxResample(src, cols, rows);
    var cv;
    if (typeof OffscreenCanvas !== "undefined") cv = new OffscreenCanvas(cols, rows);
    else { if (!_cv) _cv = document.createElement("canvas"); cv = _cv; cv.width = cols; cv.height = rows; }
    var c = cv.getContext("2d", { willReadFrequently: true });
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.clearRect(0, 0, cols, rows);
    c.drawImage(src, 0, 0, cols, rows);
    return c.getImageData(0, 0, cols, rows);
  }
  function dims(src) {
    if (!src) return [0, 0];
    if (src.videoWidth) return [src.videoWidth, src.videoHeight];
    if (src.naturalWidth) return [src.naturalWidth, src.naturalHeight];
    return [src.width || 0, src.height || 0];
  }
  function grid(src, opt) {
    opt = opt || {};
    var d = dims(src), W = d[0], H = d[1];
    var cols = Math.max(4, Math.min(600, Math.round(opt.cols || 100)));
    var aspect = opt.aspect || 2;
    var rows = Math.max(2, Math.round(cols * (H / Math.max(1, W)) / aspect));
    if (opt.rows) rows = Math.max(2, Math.round(opt.rows));
    var img = sample(src, cols, rows), px = img.data;
    var set = setOf(opt.set), n = set.length - 1;
    var con = opt.contrast == null ? 1 : opt.contrast, gam = opt.gamma == null ? 1 : opt.gamma;
    var chars = new Array(rows), rgb = new Uint8ClampedArray(cols * rows * 3), lum = new Float32Array(cols * rows);
    for (var y = 0; y < rows; y++) {
      var line = "";
      for (var x = 0; x < cols; x++) {
        var i = (y * cols + x), p = i * 4, a = px[p + 3] / 255;
        var r = px[p] * a, g = px[p + 1] * a, b = px[p + 2] * a;
        var L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        L = (L - 0.5) * con + 0.5;
        L = L < 0 ? 0 : L > 1 ? 1 : L;
        if (gam !== 1) L = Math.pow(L, 1 / gam);
        if (opt.invert) L = 1 - L;
        lum[i] = L;
        rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b;
        line += set.charAt(Math.round(L * n));
      }
      chars[y] = line;
    }
    return { cols: cols, rows: rows, chars: chars, rgb: rgb, lum: lum, set: set };
  }
  var PAL = { green: "#33ff66", amber: "#ffb000" };
  function draw(ctx, g, opt) {
    opt = opt || {};
    var cv = ctx.canvas, W = cv.width, H = cv.height;
    var cw = W / g.cols, ch = H / g.rows;
    var mode = opt.color || "mono";
    var bg = opt.bg || (mode === "mono" ? "#000" : "#000");
    var fg = opt.fg || PAL[mode] || "#fff";
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    var size = Math.max(4, ch * 1.02);
    ctx.font = size + "px " + (opt.font || "ui-monospace, Menlo, Consolas, monospace");
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    // squeeze glyphs to the cell width
    var mw = ctx.measureText("M").width || size * 0.6, sx = cw / mw;
    if (opt.glow) { ctx.shadowColor = fg; ctx.shadowBlur = opt.glow * ch * 0.8; }
    if (mode !== "color") ctx.fillStyle = fg;
    for (var y = 0; y < g.rows; y++) {
      var row = g.chars[y], cy = (y + 0.5) * ch;
      for (var x = 0; x < g.cols; x++) {
        var c = row.charAt(x);
        if (c === " ") continue;
        if (mode === "color") {
          var k = (y * g.cols + x) * 3;
          ctx.fillStyle = "rgb(" + g.rgb[k] + "," + g.rgb[k + 1] + "," + g.rgb[k + 2] + ")";
        }
        var cx = (x + 0.5) * cw;
        if (sx < 0.98 || sx > 1.02) {
          ctx.setTransform(sx, 0, 0, 1, cx * (1 - sx), 0);
          ctx.fillText(c, cx, cy);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        } else ctx.fillText(c, cx, cy);
      }
    }
    ctx.shadowBlur = 0;
    if (opt.scanlines) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      for (var s = 0; s < H; s += 3) ctx.fillRect(0, s, W, 1);
    }
    ctx.restore();
  }
  function render(src, out, opt) {
    var ctx = out && out.getContext ? out.getContext("2d") : out;
    var g = grid(src, opt);
    draw(ctx, g, opt);
    return g;
  }
  function text(g) { return g.chars.join("\n"); }
  function esc(c) { return c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c === '"' ? "&quot;" : c; }
  function html(g, opt) {
    opt = opt || {};
    var mode = opt.color || "mono", out = "";
    for (var y = 0; y < g.rows; y++) {
      for (var x = 0; x < g.cols; x++) {
        var c = g.chars[y].charAt(x);
        if (mode === "color" && c !== " ") {
          var k = (y * g.cols + x) * 3;
          out += '<span style="color:rgb(' + g.rgb[k] + "," + g.rgb[k + 1] + "," + g.rgb[k + 2] + ')">' + esc(c) + "</span>";
        } else out += esc(c);
      }
      out += "\n";
    }
    var fg = opt.fg || PAL[mode] || "#fff", bg = opt.bg || "#000";
    return '<pre style="font-family:ui-monospace,Menlo,Consolas,monospace;line-height:1;font-size:8px;color:' + fg + ";background:" + bg + ';padding:8px">' + out + "</pre>";
  }
  var api = { SETS: SETS, grid: grid, draw: draw, render: render, text: text, html: html, setOf: setOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MESAscii = api;
})(typeof self !== "undefined" ? self : this);
