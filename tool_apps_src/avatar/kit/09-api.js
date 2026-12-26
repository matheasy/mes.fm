/* ---------- the whole doll ---------- */
var SIT = .66;       // in the wheelchair the legs are drawn shorter from y = 400 down, as seen from the front
function doll(a, o) { layer([-330, -190, 330, 800], function () { doll1(a, o); }); }
function lowerBody(a, M, sit) { if (!sit) return skinBody(a, M), dress(a, M); var w = M.sh + 1;
    C.save(); C.beginPath(); C.rect(-300, -200, 600, 604); C.clip(); skinBody(a, M); dress(a, M); C.restore();
    C.save(); C.translate(0, 400); C.scale(1, SIT); C.translate(0, -400); C.save(); C.beginPath(); C.rect(-w, 406, 2 * w, 400); C.clip(); skinBody(a, M); C.restore(); C.beginPath(); C.rect(-300, 400, 600, 400); C.clip(); noArms = true; dress(a, M); noArms = false; C.restore();
    C.save(); C.beginPath(); C.rect(-300, 400, 300 - w, 90); C.rect(w, 400, 300 - w, 90); C.clip(); skinArms(a, M); C.restore(); }
function doll1(a, o) {
  var M = metrics(a), sit = a.extra === "wheel"; M.grip = grips(a);
  C.save(); LW = LW0; if (sit && !o.still) C.translate(0, 316 * (1 - SIT) * M.ky);
  function body(fn) { C.save(); C.translate(0, 178); C.scale(M.kx, M.ky); C.translate(0, -178); var k = LW; LW = LW0 / Math.sqrt(M.kx * M.ky); fn(); LW = k; C.restore(); }
  body(function () { behind(a, M); }); hatBack(a); hairBack(a);
  body(function () { bagBack(a, M); lowerBody(a, M, sit); });
  ears(a); face(a); features(a); earrings(a); if (!spectacles.under) spectacles(a); hairFront(a); 
  body(function () { neckwear(a, M, 1); }); hairOver(a); hat(a); face3(a);
  body(function () { heldThings(a, M); });
  gemsOn(a, M); C.restore();
}
function gemsOn(a, M) { a.gems.forEach(function (g) { var y = g.y, x = g.x; if (y > 178) { y = 178 + (y - 178) * M.ky; x *= M.kx; } gem(g.t, x, y, g.s, g.c); }); }
function face3() { }
/* draw(ctx, avatar, x, y, size, {crop: "full" | "face", round: true, bg: "#rrggbb" | true (the avatar's own background), pet: true})
   fills the square x, y, size, size. Synchronous, no network, leaves the context as it was. */
function draw(ctx, av, x, y, size, o) {
  if (!ctx || !av || !(size > 0)) return; o = o || {}; var keep = C, a = av.__n ? av : norm(av), f = o.crop === "face" || o.crop === "bust"; C = ctx; ctx.save();
  try {
    ctx.translate(x, y); if (o.round) { ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, 6.2832); ctx.clip(); } else if (f || o.bg) { ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip(); }
    if (o.bg) backdrop(a, size, o.bg === true ? null : o.bg);
    var V = view(a, o); ctx.scale(size / V.s, size / V.s); ctx.translate(-V.x, -V.y); if (f) o = { still: 1, crop: o.crop, flat: o.flat, yaw: o.yaw, pitch: o.pitch };
    if (o.pet && !f && a.pet !== "none") C.save(), C.translate(V.px, V.floor), pet3(a), C.restore();
    if (o.flat || !solidInto(a, f ? { still: 1, crop: o.crop } : o, f ? V : { x: V.x, y: V.y, s: V.s }, V.s, o.yaw, o.pitch)) doll(a, o);
  } finally { ctx.restore(); C = keep; }
}
function view(a, o) {      // the square of doll units that is shown
  var M = metrics(a), up = topOf(a);
  if (o.crop === "face") { var s = 244 + Math.max(0, -up - 20) * .8; return { x: -s / 2, y: 196 - s + 4, s: s }; }
  if (o.crop === "bust") { s = 330 + Math.max(0, -up - 20) * .8; return { x: -s / 2, y: 300 - s, s: s }; }
  var h = M.toe + 10 - up, tall = o.rel ? 800 : h + 14, p = o.pet && a.pet !== "none"; if (!o.rel) tall = Math.max(tall, p ? 520 : 300); return { x: -tall / 2 + (p ? 45 : 0), y: M.toe + 8 - tall, s: tall, floor: M.toe, px: 150 };
}
function topOf(a) { var t = { none: -14, top: -92, witch: -108, santa: -56, party: -86, unicorn: -84, bunny: -94, chef: -88, crown: -54, tiara: -40, halo: -64, cowboy: -54, space: -44, grad: -48, viking: -54, pom: -62, catears: -40, mouse: -52, pirate: -58, fedora: -44, sun: -34, dino: -50, tiara2: 0 }[a.hat]; if (t == null) t = -34; var h = { bun: -62, messybun: -74, bigafro: -80, afro: -50, spacebuns: -42, mohawk: -60, spiky: -46, quiff: -38, curlypig: -46, bubble: -42, pony: -40, halfbun: -50, flat: -48, manbun: -42, curlytop: -34 }[a.hair]; if (h == null) h = -26; return hatHides(a) ? t : Math.min(t, h); }

function pet3(a) { layer([-170, -260, 170, 40], function () { pet(a); }); }
function car3(a) { layer([-260, -260, 260, 40], function () { car(a); }); }
/* ---------- one part drawn alone, for the picker's little pictures: the doll cropped to the part ---------- */
var CROPS = { hair: [-140, -78, 280], fringe: [-84, -22, 168], eyes: [-60, 74, 120, 1], lash: [-60, 74, 120, 1], brows: [-60, 44, 120, 1], nose: [-34, 100, 68, 1], lips: [-34, 120, 68, 1], lipst: [-34, 120, 68, 1], beard: [-90, 82, 180], shadow: [-60, 68, 120, 1], blush: [-84, 8, 168], mark: [-84, 8, 168], face: [-100, -16, 200, 1], glasses: [-84, 22, 168], ear: [-100, 40, 200], neck: [-84, 158, 168, 2], hat: [-120, -104, 240],
  top: [-122, 176, 244, 2], topP: [-122, 176, 244, 2], print: [-66, 210, 132, 2], jersey: [-122, 176, 244, 2], jacket: [-160, 176, 320, 2], bottom: [-170, 372, 340, 2], botP: [-120, 376, 240, 2], shoes: [-72, 584, 144, 2], socks: [-90, 540, 180, 2], wrist: [-136, 356, 96, 2] };
function part(ctx, av, key, x, y, size) {
  var a = norm(av), c = CROPS[key], keep = C, id = a[key]; if (a.extra === "wheel" && key !== "extra") a.extra = "none"; if (/^dress/.test(key) && id !== "none") { ctx.save(); ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip(); var dm = metrics(a), dl = DR[a.dress] ? DR[a.dress][1].s : 640, dy = 178 + 3 * dm.ky, ds = Math.max(330, (dl + 40 - 181)) * dm.ky; ctx.translate(x, y); ctx.scale(size / ds, size / ds); ctx.translate(ds / 2, -dy); C = ctx; if (HAIR[a.hair] && HAIR[a.hair].L > 190) a.hair = "bun"; a.jacket = "none"; a.bag = "none"; try { doll(a, { still: 1 }); } finally { ctx.restore(); C = keep; } return; }
  if ((key === "extra" || key === "bag") && !/^(none|ball|basket|skate|wheel|cane|crutch|suit|cape)$/.test(id)) c = /^(balloon|kite|umbrella|wings|angel|butter|devil|sword|flag)$/.test(id) ? [-200, 130, 400, 2] : /back|mini|school|string|guitar/.test(id) ? [-130, 176, 260, 2] : key === "bag" ? [-40, 330, 170, 2] : [-170, 330, 170, 2];
  if (/^dress/.test(key) || key === "body" || key === "pose" || key === "age" || !c && (key === "bag" || key === "extra")) return draw(ctx, a, x, y, size, {});
  C = ctx; ctx.save();
  try {
    ctx.translate(x, y);
    if (key === "pet" || key === "car") { if (id !== "none") { ctx.translate(size / 2, size * .9); var k = size / (key === "pet" ? 190 : id === "limo" ? 410 : 330); ctx.scale(k, k); LW = LW0; if (key === "pet") pet3(a); else car3(a); } return; }
    if (key === "bottle" || key === "click") { ctx.translate(size / 2, size / 2); ctx.scale(size / 100, size / 100); LW = LW0; if (id !== "none") { if (key === "bottle") bottle(a, 0, 0, 1); else clicker(a, 0, -28, 1.5); } return; }
    if (!c) return;
    ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip(); var M = metrics(a), s = c[2], X = c[0], Y = c[1]; if (c[3] === 2) { Y = 178 + (Y - 178) * M.ky; s *= Math.max(M.kx, M.ky); X *= M.kx; if (key === "shoes" || key === "socks") Y = M.toe + 6 - s; if (key === "wrist") { X = -(M.sh + 34) * M.kx - s / 2; Y = 178 + (412 - 178) * M.ky - s * .55; } }
    if (key !== "jersey" && /^(top|topP|print)$/.test(key)) { a.jersey = "none"; a.jacket = "none"; a.dress = "none"; } if (key === "jersey") { a.jacket = "none"; a.dress = "none"; } if (/^bot/.test(key)) a.dress = "none"; if (/^(eyes|lash|brows|shadow)$/.test(key)) { a.glasses = "none"; a.fringe = "none"; } if (key === "hair" || key === "fringe") { if (hatHides(a)) a.hat = "none"; } if (key === "hat" || key === "jacket" || key === "neck") { if (key !== "hat") { a.bag = "none"; if (HAIR[a.hair] && HAIR[a.hair].L > 200) a.hair = "bun"; } } if (key === "ear" && HAIR[a.hair]) a.hair = "bun", a.hat = "none";
    ctx.scale(size / s, size / s); ctx.translate(-X, -Y); doll(a, { still: 1 });
  } finally { ctx.restore(); C = keep; }
}
var API = { version: 1, KEY: KEY, options: O, fields: F, jerseys: JER, sports: SPORT, defaults: function () { return norm({}); }, normalize: norm, cleanName: cleanName, encode: encode, decode: decode, current: current, list: list, useCode: useCode, store: store, putStore: put,
  backdrop: function (ctx, av, size) { var k = C; C = ctx; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip(); try { backdrop(norm(av), size, null); } finally { ctx.restore(); C = k; } },
  draw: draw, part: part, view: view, metrics: metrics, topOf: function (a) { return topOf(norm(a)); }, gem: function (ctx, t, x, y, r, c) { var k = C; C = ctx; gem(t, x, y, r, c); C = k; }, scene: function (ctx, fn) { var k = C; C = ctx; ctx.save(); LW = LW0; try { fn(K); } finally { ctx.restore(); C = k; } }, util: { mix: mix, dk: dk, lt: lt, al: al, lum: lum } };
