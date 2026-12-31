/* ---------- the solid person (2026-12-26): the drawing becomes a real rounded shape, lit by real lights, that can turn ----------
   The doll is drawn in six sheets (behind, body, head, glasses, hair + hat, things in the hands). Every sheet gets a height for each spot: the
   head is an egg with a nose, everything else is blown up like a balloon from its own outline (Poisson). WebGL then draws the sheets as curved
   surfaces, one over the other. Without WebGL (or for tiny pictures) the flat drawing of 09-api.js is used, so nothing depends on this file. */
var SOLID = 0, GLX = null, GLBAD = 0, KEPT3 = [], SHEETS = ["behind", "skull", "body", "head", "spec", "front", "held"];
function sheetDraw(a, o, M, k) {      // one sheet of the doll, in doll units
  var sit = a.extra === "wheel"; C.save(); LW = LW0; if (sit && !o.still) C.translate(0, 316 * (1 - SIT) * M.ky);
  function body(fn) { C.save(); C.translate(0, 178); C.scale(M.kx, M.ky); C.translate(0, -178); var q = LW; LW = LW0 / Math.sqrt(M.kx * M.ky); fn(); LW = q; C.restore(); }
  if (k === "behind") { body(function () { behind(a, M); }); hatBack(a); hairBack(a); body(function () { bagBack(a, M); }); }
  if (k === "body") body(function () { lowerBody(a, M, sit); });
  if (k === "skull") { var hs = hairOf(a), hc = hs && !hs.thin ? a.hairC : a.skin; fill("M-74 84C-74 28 -46 -3 0 -3C46 -3 74 28 74 84C74 112 60 140 38 154C16 162 -16 162 -38 154C-60 140 -74 112 -74 84Z", hc); }
  if (k === "head") { ears(a); face(a); features(a); hairFront(a, 1); earrings(a); }
  if (k === "spec") { if (!spectacles.under) spectacles(a); }
  if (k === "front") { hairFront(a, 2); body(function () { neckwear(a, M, 1); }); hairOver(a); hat(a); }
  if (k === "held") { body(function () { heldThings(a, M); }); gemsOn(a, M); }
  C.restore();
}
/* blow a shape up: solve "every cell is the mean of its neighbours plus a bit" inside the outline; the root of that is a sphere for a disc and a pipe for a strip */
function inflate(al8, w, h, cell) {
  var n = w * h, u = new Float32Array(n), i, x, y, it, f = cell * cell, on = new Uint8Array(n); for (i = 0; i < n; i++) on[i] = al8[i] > 110 ? 1 : 0;
  for (it = 0; it < 90; it++) for (var c = 0; c < 2; c++) for (y = 1; y < h - 1; y++) for (x = 1 + ((y + c) & 1); x < w - 1; x += 2) { i = y * w + x; if (on[i]) { var v = (u[i - 1] + u[i + 1] + u[i - w] + u[i + w] + 4 * f) * .25; u[i] += 1.86 * (v - u[i]); if (u[i] < 0) u[i] = 0; } }
  for (i = 0; i < n; i++) u[i] = Math.sqrt(u[i]) * .78; return u;
}
function soften(u, w, h, n) { var t = new Float32Array(u.length), x, y, i; while (n--) { for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; t[i] = (u[y * w + Math.max(0, x - 1)] + 2 * u[i] + u[y * w + Math.min(w - 1, x + 1)]) / 4; } for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; u[i] = (t[Math.max(0, y - 1) * w + x] + 2 * t[i] + t[Math.min(h - 1, y + 1) * w + x]) / 4; } } return u; }
/* The surface has to reach height b exactly at the outline: the cells just outside are pulled down (or, for the face, carried on: keep) so that
   the soft edge of the picture does not fall off a cliff when it turns. */
function spread(z, b, A, w, h, keep) { var on = new Uint8Array(z.length), i, x, y, t; for (i = 0; i < on.length; i++) on[i] = A[i] > 110 ? 1 : 0; for (t = 0; t < 3; t++) { var add = []; for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { i = y * w + x; if (on[i]) continue; var s = 0, n = 0; [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1].forEach(function (q) { if (!on[q]) return; n++; if (keep || t) { s += z[q]; return; } var f = Math.max(.35, Math.min(1, (A[q] - 100) / Math.max(1, A[q] - A[i]))); s += b[i] + (z[q] - b[i]) * (1 - 1 / f) * .6; }); if (n) add.push([i, s / n]); } add.forEach(function (q) { z[q[0]] = q[1]; on[q[0]] = 1; }); } }
function eggZ(x, y, g) { var q = 1 - Math.pow(x / (70 + g), 2) - Math.pow((y - 86) / (y < 86 ? 88 + g : 96 + g), 2); return q > 0 ? Math.sqrt(q) * (64 + g) : 0; }
function bumpZ(x, y, cx, cy, rx, ry, h) { var q = 1 - Math.pow((x - cx) / rx, 2) - Math.pow((y - cy) / ry, 2); return q > 0 ? q * q * (3 - 2 * q) * h : 0; }
function faceZ(x, y, a) { var s = small(a) ? .75 : 1, ax = Math.abs(x); return eggZ(x, y, a.age === "baby" ? 8 : small(a) ? 4 : 2) + bumpZ(x, y, 0, 126, 13, 34, 11 * s) + bumpZ(x, y, 0, 131, 15, 11, 7 * s) + bumpZ(ax, y, 37, 134, 24, 24, 6) + bumpZ(x, y, 0, 155, 24, 13, 4.5) + bumpZ(x, y, 0, 172, 20, 13, 5) + bumpZ(ax, y, 30, 72, 30, 15, 4) - bumpZ(ax, y, 31, 104, 27, 19, 6); }
var VS = "attribute vec3 p;attribute vec3 n;attribute vec3 t;uniform vec4 v;uniform vec4 r;uniform float m;varying vec2 u;varying vec3 N;varying float A;varying vec3 T;varying vec2 q;" +
  "void main(){vec3 a=vec3(p.xy,mix(t.z*2.-p.z+9.,p.z,m*.5+.5));vec3 b=vec3(n.xy,m>0.?n.z:-.12*n.z);q=p.xy;u=t.xy;A=1.;" +
  "vec3 c=vec3(a.x,a.y-r.w,a.z);c=vec3(c.x*r.x+c.z*r.y,c.y,-c.x*r.y+c.z*r.x);b=vec3(b.x*r.x+b.z*r.y,b.y,-b.x*r.y+b.z*r.x);float s=sin(r.z),o=cos(r.z);c=vec3(c.x,c.y*o+c.z*s,-c.y*s+c.z*o);b=vec3(b.x,b.y*o+b.z*s,-b.y*s+b.z*o);" +
  "vec3 k=vec3(0.,1.,0.);k=vec3(k.x,k.y*o,-k.y*s);T=k;float w=1.-c.z/2600.;N=b;gl_Position=vec4((c.x-v.x)*v.z,-(c.y+r.w-v.y)*v.w,-c.z/900.*w,w);}";
var FS = "precision mediump float;uniform sampler2D S;uniform sampler2D O;uniform vec3 g;varying vec2 u;varying vec3 N;varying vec3 T;varying vec2 q;" +
  "float f(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}" +
  "void main(){vec4 c=texture2D(S,u);if(c.a<.01)discard;vec3 k=c.rgb/c.a;vec4 e=texture2D(O,u);vec3 n=normalize(N);n.y=-n.y;" +
  "vec3 L=normalize(vec3(-.40,.42,.95)),F=normalize(vec3(.8,.05,.55)),V=vec3(0.,0.,1.),H=normalize(L+V);" +
  "float d=dot(n,L),w=clamp((d+.3)/1.3,0.,1.);w=w*w*(3.-2.*w);float l=max(dot(n,F),0.),up=n.y*.5+.5;" +
  "vec3 I=mix(vec3(.545,.47,.48),vec3(.58,.58,.62),up)+vec3(.50,.485,.45)*w+vec3(.06,.07,.10)*l;I*=mix(vec3(.62,.45,.47),vec3(1.),e.r);" +
  "vec3 o=k*I;float z=max(dot(n,H),0.);" +
  "if(g.x>.5){vec3 t=normalize(T-n*dot(T,n));float x=dot(t,H),y=sqrt(max(0.,1.-x*x));float s=.8+.4*f(vec2(floor(q.x*.9),3.)),b=dot(k,vec3(.3,.59,.11));o+=(k*.8+.2)*(pow(y,60.)*.34*s+pow(y,12.)*.08)*(1.-.62*b)*smoothstep(-.1,.6,d)*e.r;}" +
  "else o+=vec3(1.,.97,.92)*(pow(z,34.)*g.y+pow(z,6.)*g.y*.35)*e.r;" +
  "float r=pow(1.-clamp(n.z,0.,1.),2.6)*smoothstep(-.05,.3,n.z);o+=(k*.55+vec3(.18,.17,.24))*r*.36*(up*.8+.2);" +
  "gl_FragColor=vec4(clamp(o,0.,1.)*c.a,c.a);}";
function glStart() {
  if (GLX || GLBAD) return GLX; if (typeof document === "undefined") { GLBAD = 1; return null; }
  try {
    var c = document.createElement("canvas"), g = c.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, stencil: false }); if (!g) throw 0;
    function s(t, x) { var q = g.createShader(t); g.shaderSource(q, x); g.compileShader(q); if (!g.getShaderParameter(q, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(q)); return q; }
    var p = g.createProgram(); g.attachShader(p, s(g.VERTEX_SHADER, VS)); g.attachShader(p, s(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error("link");
    GLX = { c: c, g: g, p: p, max: Math.min(1536, g.getParameter(g.MAX_TEXTURE_SIZE)) }; ["p", "n", "t"].forEach(function (k) { GLX["a" + k] = g.getAttribLocation(p, k); }); ["v", "r", "m", "S", "O", "g"].forEach(function (k) { GLX["u" + k] = g.getUniformLocation(p, k); });
    c.addEventListener("webglcontextlost", function (e) { e.preventDefault(); GLX = null; KEPT3 = []; GLBAD = 1; setTimeout(function () { GLBAD = 0; }, 1500); });
  } catch (e) { GLBAD = 1; GLX = null; } return GLX;
}
/* the sheets of one person as surfaces on the graphics chip; kept for the last few people */
function solidOf(a, o, px) {
  var G = glStart(); if (!G) return null; var f = o.crop === "face" || o.crop === "bust", M = metrics(a), up = topOf(a), wide = !f && /^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag|cape|wheel)$/.test(a.extra);
  var X0 = f ? -190 : wide ? -300 : -215, X1 = -X0, Y0 = Math.min(up, wide && a.extra !== "wheel" ? -170 : up) - 14, Y1 = f ? 345 : Math.max(M.toe, 0) + 22, k = Math.min(px, G.max / Math.max(X1 - X0, Y1 - Y0)), i, j;
  k = [.3, .5, .8, 1.2, 1.7, 2.3, 3, 4, 5.5].filter(function (q) { return q >= k * .92; })[0] || k; k = Math.min(k, G.max / Math.max(X1 - X0, Y1 - Y0));
  var key = JSON.stringify(a) + (f ? "f" : "b") + (o.still ? "s" : "") + k.toFixed(2); for (i = 0; i < KEPT3.length; i++) if (KEPT3[i].key === key) { var hit = KEPT3.splice(i, 1)[0]; KEPT3.unshift(hit); return hit; }
  var g = G.g, w = Math.ceil((X1 - X0) * k), h = Math.ceil((Y1 - Y0) * k), cell = f ? 4 : 4.6, gw = Math.ceil((X1 - X0) / cell) + 1, gh = Math.ceil((Y1 - Y0) / cell) + 1, R = { key: key, s: [], M: M, a: a };
  var keep = C, mg = M.grip; M.grip = grips(a); var shots = [], small0 = document.createElement("canvas"); small0.width = gw; small0.height = gh; var sx = small0.getContext("2d", { willReadFrequently: true });
  SOLID = 1; try {
    SHEETS.forEach(function (n) {
      if (f && n === "held" && !a.gems.length || n === "spec" && a.glasses === "none") return; var c = document.createElement("canvas"); c.width = w; c.height = h; C = c.getContext("2d", { willReadFrequently: true }); C.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k); LAYER = 1;
      try { sheetDraw(a, o, M, n); } finally { LAYER = 0; } sx.globalCompositeOperation = "copy"; sx.imageSmoothingQuality = "high"; sx.drawImage(c, 0, 0, gw, gh); var d = sx.getImageData(0, 0, gw, gh).data, A8 = new Uint8Array(gw * gh), any = 0; for (i = 0; i < A8.length; i++) { A8[i] = d[i * 4 + 3]; if (A8[i] > 40) any = 1; } if (any) shots.push({ n: n, c: c, A: A8 });
    });
  } finally { SOLID = 0; C = keep; M.grip = mg; }
  // heights
  var rimY = hatHides(a) === 1 && RIM[a.hat] ? RIM[a.hat][0] : null;      // under a hat the hair behind the head starts as deep as the hat and only then falls back
  var bz = null, sheet = {}; shots.forEach(function (q) { sheet[q.n] = q; }); if (sheet.body) bz = soften(inflate(sheet.body.A, gw, gh, cell), gw, gh, 2);
  shots.forEach(function (q) {
    var z = new Float32Array(gw * gh), b = new Float32Array(gw * gh), u = q.n === "body" ? bz : soften(inflate(q.A, gw, gh, cell), gw, gh, 1), x, y, e; q.z = z; q.b = b;
    for (j = 0; j < gh; j++) for (i = 0; i < gw; i++) {
      e = j * gw + i; x = X0 + i * (X1 - X0) / (gw - 1); y = Y0 + j * (Y1 - Y0) / (gh - 1); var B = bz ? bz[e] : 0, foot = bumpZ(Math.abs(x), y, M.fx * M.kx, M.toe - 6, 34, 34, 26);
      if (q.n === "body") z[e] = u[e] + (u[e] > 0 ? foot : 0);
      else if (q.n === "behind") { var dn = rimY == null || y > 190 ? 1 : Math.max(0, Math.min(1, (y - rimY + 6) / 70)); dn = dn * (2 - dn); b[e] = 6 - 32 * dn; z[e] = b[e] + u[e] * (.45 + .3 * dn); }
      else if (q.n === "skull") { b[e] = 8; z[e] = 8 + eggZ(x, y, a.age === "baby" ? 13 : 9); } else if (q.n === "head") { var E = faceZ(x, y, a); b[e] = 8; z[e] = E > 0 ? 8 + E : u[e] * .4; }
      else if (q.n === "spec") { b[e] = z[e] = 22 + Math.max(24, eggZ(x * .8, 104, 0)); }
      else if (q.n === "front") { var H1 = eggZ(x, y, a.age === "baby" ? 13 : 10), base = Math.max(H1 ? 8 + H1 : 0, y > 150 ? B * .8 + 6 : 0); var hd = Math.max(0, Math.min(1, (y - 120) / 50)); b[e] = 8 * (1 - hd) + (base + 2) * hd; z[e] = base + Math.min(20, u[e] * .42); }
      else { b[e] = B * .6; z[e] = B + 10 + u[e] * .6; }
    }
    if (q.n === "front") soften(z, gw, gh, 1); spread(z, b, q.A, gw, gh, q.n === "head" || q.n === "front" || q.n === "spec" || q.n === "held" || q.n === "skull"); if (q.n === "front" || q.n === "body") soften(z, gw, gh, 1); if (q.n === "behind") soften(z, gw, gh, 2); if (q.n === "head") soften(z, gw, gh, 1);
  });
  // soft shadows a sheet throws on the ones under it, and the shade in the hollows: one small picture per sheet
  shots.forEach(function (q, qi) {
    var c = document.createElement("canvas"), sw = gw * 2, shh = gh * 2; c.width = sw; c.height = shh; var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, sw, shh);
    var kk = 2 / cell; for (j = qi + 1; j < shots.length; j++) { if (shots[j].n === "spec" || shots[j].n === "skull") continue; var far = q.n === "behind" ? 16 : q.n === "body" && shots[j].n === "head" ? 13 : 7; x.save(); x.shadowColor = "rgba(0,0,0," + (q.n === "behind" ? .8 : q.n === "head" ? .5 : .62) + ")"; x.shadowBlur = far * 1.5 * kk; x.shadowOffsetX = far * .4 * kk + 4000; x.shadowOffsetY = far * kk; x.drawImage(shots[j].c, -4000, 0, sw, shh); x.restore(); }
    var bl = soften(Float32Array.from(q.z), gw, gh, 14), im = x.getImageData(0, 0, sw, shh), D = im.data; for (j = 0; j < shh; j++) for (i = 0; i < sw; i++) { var e = (j >> 1) * gw + (i >> 1), v = q.A[e] > 200 ? Math.max(0, Math.min(.5, (bl[e] - q.z[e]) / 26)) : 0, p = (j * sw + i) * 4; D[p] = D[p + 1] = D[p + 2] = D[p] * (1 - v); } x.putImageData(im, 0, 0); q.o = c;
  });
  // to the graphics chip
  if (!G.ix || G.iw !== gw || G.ih !== gh) { var ix = new Uint16Array((gw - 1) * (gh - 1) * 6), t = 0; for (j = 0; j < gh - 1; j++) for (i = 0; i < gw - 1; i++) { var e0 = j * gw + i; ix[t++] = e0; ix[t++] = e0 + 1; ix[t++] = e0 + gw; ix[t++] = e0 + 1; ix[t++] = e0 + gw + 1; ix[t++] = e0 + gw; } R.ix = ix; }
  R.ib = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, R.ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, R.ix, g.STATIC_DRAW); R.n = R.ix.length; R.ix = null;
  function tex(c, big) { var t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); return t; }
  var dx = (X1 - X0) / (gw - 1), dy = (Y1 - Y0) / (gh - 1); shots.forEach(function (q) {
    var v = new Float32Array(gw * gh * 9), e = 0, z = q.z; for (j = 0; j < gh; j++) for (i = 0; i < gw; i++) {
      var o0 = j * gw + i, l = i ? o0 - 1 : o0, r = i < gw - 1 ? o0 + 1 : o0, uu = j ? o0 - gw : o0, dd = j < gh - 1 ? o0 + gw : o0;
      var nx = (z[l] - z[r]) / Math.max(dx, (r - l) * dx), ny = (z[uu] - z[dd]) / Math.max(dy, (dd - uu) / gw * dy), m = Math.hypot(nx, ny, 1.05);
      v[e++] = X0 + i * dx; v[e++] = Y0 + j * dy; v[e++] = z[o0]; v[e++] = nx / m; v[e++] = ny / m; v[e++] = 1.05 / m; v[e++] = i / (gw - 1); v[e++] = j / (gh - 1); v[e++] = q.b[o0];
    }
    var vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, vb); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW); R.s.push({ n: q.n, vb: vb, t: tex(q.c), o: tex(q.o) }); R.px = (R.px || 0) + q.c.width * q.c.height; q.c.width = q.o.width = 0;
  });
  KEPT3.unshift(R); function all() { return KEPT3.reduce(function (n, q) { return n + q.px; }, 0); } while (KEPT3.length > 5 || KEPT3.length > 1 && all() > 26e6) { var old = KEPT3.pop(); g.deleteBuffer(old.ib); old.s.forEach(function (q) { g.deleteBuffer(q.vb); g.deleteTexture(q.t); g.deleteTexture(q.o); }); } return R;
}
var SPEC = { behind: 1, skull: 1, body: 0, head: 0, spec: 0, front: 1, held: 0 };
/* a picture (canvas, use it at once) of the square V = {x, y, s} of doll units, px pixels wide, turned by yaw (and pitch) in radians */
function solidPic(a, o, V, pw, ph, yaw, pitch) {
  if (pw < 8 || pw > 4096 || ph > 4096) return null; var R = solidOf(a, o, pw / V.s); if (!R) return null; var G = GLX, g = G.g, c = G.c; if (c.width < pw || c.height < ph) { c.width = Math.max(c.width, pw); c.height = Math.max(c.height, ph); }
  g.viewport(0, c.height - ph, pw, ph); g.enable(g.SCISSOR_TEST); g.scissor(0, c.height - ph, pw, ph); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.useProgram(G.p); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.disable(g.CULL_FACE);
  var vh = V.s * ph / pw; g.uniform1i(G.uS, 0); g.uniform1i(G.uO, 1); var py = o.crop === "face" || o.crop === "bust" ? 150 : 300; g.uniform4f(G.ur, Math.cos(yaw || 0), Math.sin(yaw || 0), pitch || 0, py);
  // the square's middle at 0,0; the tall side follows the wide one
  g.uniform4f(G.uv, V.x + V.s / 2, V.y + vh / 2, 2 / V.s, 2 / vh); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, R.ib);
  function sheet(q, m) {
    g.clear(g.DEPTH_BUFFER_BIT); g.bindBuffer(g.ARRAY_BUFFER, q.vb);[["ap", 0], ["an", 12], ["at", 24]].forEach(function (z) { g.enableVertexAttribArray(G[z[0]]); g.vertexAttribPointer(G[z[0]], 3, g.FLOAT, false, 36, z[1]); });
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, q.o); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, q.t); g.uniform3f(G.ug, SPEC[q.n], q.n === "head" ? .10 : q.n === "body" ? .07 : .3, 0); g.uniform1f(G.um, m); g.drawElements(g.TRIANGLES, R.n, g.UNSIGNED_SHORT, 0);
  }
  // turned: the far half of the hair and the body shows past the near half, so the backs are drawn first (each sheet mirrored)
  // and slices between the two halves close the seam along the outline
  function backs(q) { (q.n === "front" ? [-1] : [-1, -.75, -.5, -.25, 0, .25, .5, .7, .85, .95]).forEach(function (m) { sheet(q, m); }); }
  if (yaw || pitch) R.s.forEach(function (q) { if (q.n === "behind") backs(q); }); R.s.forEach(function (q) { if (q.n === "behind") sheet(q, 1); }); if (yaw || pitch) R.s.forEach(function (q) { if (q.n === "skull") { sheet(q, -1); sheet(q, 1); } });
  if (yaw || pitch) R.s.forEach(function (q) { if (q.n === "front" || q.n === "body") backs(q); });
  R.s.forEach(function (q) { if (q.n !== "behind" && q.n !== "skull") sheet(q, 1); });
  return c;
}
/* paint the solid person into C's square of doll units V, V.s units wide and hu units high */
function solidInto(a, o, V, hu, yaw, pitch) {
  if (GLBAD || LAYER || !C.getTransform) return false; var T = C.getTransform(), S = T && T.a; if (!S || T.b || T.c || S < 0) return false; var pw = Math.min(2600, Math.round(V.s * S)), ph = Math.round(pw * hu / V.s); if (pw < 40 || ph > 4000) return false;
  var c = solidPic(a, o, V, pw, ph, yaw || 0, pitch || 0); if (!c) return false; C.drawImage(c, 0, 0, pw, ph, V.x, V.y, V.s, hu); return true;
}
/* the person with the floor at their soles, for scenes and games: solid when it can be, flat when not. o = {yaw, pitch} */
function person(a, o) { o = o || {}; var M = metrics(a), up = topOf(a) - 14, w = /^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag|cape|wheel)$/.test(a.extra) ? 300 : 215; if (!solidInto(a, {}, { x: -w, y: up, s: 2 * w }, M.toe + 22 - up, o.yaw, o.pitch)) doll(a, {}); }
K.person = person; K.solid = function (a, o, V, hu, yaw, pitch) { return solidInto(norm(a), o, V, hu, yaw, pitch); };
API.solid = function () { return !!glStart(); };
