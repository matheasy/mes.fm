// node tool_apps_src/avatar-tests.js : the kit (all options draw, codes, nicknames) and lib.js (words, picture, village, backup)
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), { execFileSync } = require("child_process"), here = __dirname;
let ok = 0, bad = 0; function t(name, c, extra) { if (c) ok++; else { bad++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); } }
execFileSync("node", [path.join(here, "avatar/make-kit.js"), "--check"], { stdio: "pipe" }); ok++;      // the built kit is up to date
const mem = {}, w = { localStorage: { getItem: (k) => mem[k] || null, setItem: (k, v) => { mem[k] = v; } } }; w.window = w; vm.createContext(w);
const src = fs.readFileSync(path.join(here, "../mes.fm/main_js/avatar-kit.js"), "utf8"); vm.runInContext(src, w); const A = w.MESAvatar, L = require("./avatar/lib.js")(A);
t("kit is plain ASCII", /^[\x00-\x7f]*$/.test(src)); t("kit uses no network", !/fetch\(|XMLHttpRequest|https?:\/\//.test(src));

/* every option of every list draws, without NaN and with balanced save / restore */
let depth = 0; const G = { addColorStop(o, c) { if (!(o >= 0 && o <= 1) || !c || /NaN|undefined/.test(c)) throw Error("bad stop " + o + c); } };
const ctx = new Proxy({}, { get(o, k) { if (k in o) return o[k]; if (/^create/.test(String(k))) return () => G; if (k === "measureText") return () => ({ width: 20 }); if (k === "save") return () => { depth++; }; if (k === "restore") return () => { depth--; }; return (...a) => { a.forEach((v) => { if (typeof v === "number" && !isFinite(v)) throw Error("NaN in " + String(k)); }); }; }, set(o, k, v) { if (/Style$/.test(String(k)) && /NaN|undefined/.test(String(v))) throw Error("bad colour " + v); o[k] = v; return true; } });
const least = { hair: 30, eyes: 20, brows: 20, beard: 20, lips: 20, lipst: 20, shadow: 20, top: 30, jacket: 20, bottom: 30, dress: 20, shoes: 30, hat: 30, glasses: 20, bag: 20, bottle: 20, neck: 20, ear: 20, wrist: 20, click: 20, extra: 30, pet: 30, car: 25, jersey: 90 };
Object.keys(least).forEach((k) => t("enough " + k, A.options[k].length >= least[k], A.options[k].length));
A.fields.forEach((f) => { if (f[1] === "#" || f[1] === "n") return; const ids = A.options[f[1]].map((o) => o.id); t("unique " + f[0], new Set(ids).size === ids.length);
  A.options[f[1]].forEach((o, i) => { try { const av = { g: i % 2 ? "m" : "f", age: ["kid", "teen", "adult", "old"][i % 4], [f[0]]: o.id }; A.draw(ctx, av, 0, 0, 90, { pet: true, bg: true }); A.draw(ctx, av, 0, 0, 90, { crop: "face", round: true, bg: true }); A.part(ctx, av, f[0], 0, 0, 60); t("code " + f[0] + o.id, JSON.stringify(A.decode(A.encode(av))) === JSON.stringify(A.normalize(av))); } catch (e) { t("draw " + f[0] + ":" + o.id, false, e.message); } }); });
t("save / restore balanced", depth === 0, depth);

/* codes from strangers */
const full = L.surprise({}, 5); full.gems = Array.from({ length: 150 }, (_, i) => ({ t: "star", c: "#ff00aa", s: 6, x: i - 70, y: i * 3 })); full.name = "Sunny Panda"; const code = A.encode(full);
t("150 gems survive", A.decode(code).gems.length === 150); t("code in a link", !!L.readShare("https://mes.fm/avatar#f=" + code)); t("code alone", !!L.readShare(" " + code + " ")); t("damaged code refused", A.decode(code.slice(0, -3) + "abc") === null); t("rubbish refused", A.decode("hello") === null && A.decode("") === null && A.decode(null) === null);
[["Sunny Panda", "Sunny Panda"], ["fuck you", ""], ["sh1t", ""], ["f u c k", ""], ["call 0612345678", ""], ["<b>Ann</b>", null], ["", ""]].forEach(([a, b]) => { const c = A.cleanName(a); t("name " + a, b === null ? !/[<>]/.test(c) : c === b, c); });
for (let i = 0; i < 300; i++) { const n = L.nickname(i); if (A.cleanName(n) !== n) t("nickname " + n, false); } ok++;
t("useCode stores and chooses", !!A.useCode(code) && A.current().name === "Sunny Panda" && A.list().length === 1);

/* starters and surprises: children stay in ordinary clothes and without make-up or beards */
["f", "m"].forEach((g) => ["kid", "teen", "adult", "old"].forEach((age) => { const a = L.starter(g, age); t("starter " + g + age, a.g === g && a.age === age && a.beard === (g === "m" && age === "old" ? "mous" : "none")); }));
for (let i = 0; i < 400; i++) { const a = L.surprise({ age: "kid" }, i); if (a.beard !== "none" || a.lipst !== "none" || a.shadow !== "none" || /heel|block/.test(a.shoes)) t("kid surprise " + i, false, a); } ok++;
t("surprise repeats with its seed", JSON.stringify(L.surprise({}, 9)) === JSON.stringify(L.surprise({}, 9)));

/* words */
const C = (s) => L.describe(s).av, W = [
  ["A girl with long red hair, green eyes, a blue striped shirt, black jeans and white sneakers, holding a balloon, with a cat", { g: "f", hair: "long", hairC: "#b5411f", eyeC: "#3f8f56", top: "shirt", topC: "#3b7ddd", topP: "stripe", bottom: "jeans", botC: "#23252e", shoes: "sneak", shoeC: "#ffffff", extra: "balloon", pet: "cat" }],
  ["old man with a grey beard, bald, round glasses, brown cardigan and a dog", { g: "m", age: "old", hair: "bald", beard: "full", glasses: "round", jacket: "cardigan", pet: "dog" }],
  ["My brother is 8 years old, he has short curly black hair and dark skin, a red hoodie with a rocket on it and yellow boots", { g: "m", age: "kid", hair: "curlytop", hairC: "#1c1512", top: "hoodie", topC: "#e63946", print: "rocket", shoes: "boot", shoeC: "#ffd93d" }],
  ["woman in a purple polka dot dress with gold hoop earrings, red lipstick and pink heels", { g: "f", age: "adult", dress: "summer", dressP: "dots", ear: "hoop", lipst: "matte", lipC: "#e63946", shoes: "heel", shoeC: "#ff8fb1" }],
  ["boy with a Brazil jersey number 7 and blue shorts", { g: "m", jersey: "c-brazil", num: 7, bottom: "shorts", botC: "#3b7ddd" }], ["superhero girl with pink hair", { g: "f", dress: "super", extra: "cape", hairC: "#ff8fb1" }],
  ["her hair is blue and wavy, no glasses, without a hat", { hair: "wavy", hairC: "#3b7ddd", glasses: "none", hat: "none" }], ["teen with a cat on her shirt and a black leather jacket", { age: "teen", print: "cat", pet: "none", jacket: "leather", jackC: "#23252e" }],
  ["a guy with a moustache and a blue cap", { g: "m", age: "adult", beard: "mous", hat: "cap", hatC: "#3b7ddd" }], ["grandma with a green scarf", { g: "f", age: "old", neck: "scarf", neckC: "#2f9e44" }], ["", null]];
W.forEach(([s, e]) => { const a = C(s); if (!e) return t("empty text", a === null); Object.keys(e).forEach((k) => t("\"" + s.slice(0, 34) + "\" " + k, a[k] === e[k], a[k])); });
{ const b = L.starter("f", "kid"); b.pet = "fox"; const a = L.describe("yellow boots", b).av; t("words change only what they name", a.pet === "fox" && a.g === "f" && a.age === "kid" && a.shoes === "boot" && a.shoeC === "#ffd93d"); }
"(((( \\ $& [ constructor __proto__ toString 😀 and and and is is".split(" ").forEach((x) => { try { L.describe(x); L.describe("shirt " + x + " hair"); ok++; } catch (e) { t("odd word " + x, false, e.message); } });

/* a drawn "photo": plain shapes with known colours */
function photo(o) { const W0 = 300, H0 = 420, d = new Uint8ClampedArray(W0 * H0 * 4), cx = 150, cy = 160, rx = 60, ry = 80; for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) { const u = (x - cx) / rx, v = (y - cy) / ry, r = u * u + v * v; let c = [120, 170, 220]; if (v > 1.35 && Math.abs(u) < 1.9) c = o.top; if (Math.abs(u) < .4 && v > .8 && v < 1.5) c = o.skin; if (o.hair && (u * u / 1.6 + (v + .15) * (v + .15) / 1.45 < 1 && v < .2 || o.long && Math.abs(u) > .8 && Math.abs(u) < 1.35 && v > -.4 && v < 2.2)) c = o.hair; if (r < 1 && !(o.hair && v < -.78)) c = o.skin; if (r < 1 && o.beard && v > .4 && !(Math.abs(u) < .22 && v < .58)) c = o.hair || [40, 25, 20]; if (Math.pow((Math.abs(u) - .41) / .11, 2) + Math.pow((v + .13) / .075, 2) < 1) c = o.eye; const i = (y * W0 + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } return { im: { data: d, width: W0, height: H0 }, face: { cx, cy, rx, ry } }; }
{ let p = photo({ skin: [236, 188, 150], hair: [60, 36, 22], long: 1, eye: [60, 110, 180], top: [200, 30, 40] }), r = L.fromPhoto(p.im, p.face, L.starter("f", "adult")).av; t("photo: skin", L.SKIN.indexOf(L.SKIN.reduce((a, b) => dist(a, r.skin) < dist(b, r.skin) ? a : b)) <= 4, r.skin); t("photo: long hair", r.hair === "long", r.hair); t("photo: dark hair", lum(r.hairC) < .3, r.hairC); t("photo: blue eyes", r.eyeC === "#3f86c9", r.eyeC); t("photo: red top", /^#c8/.test(r.topC), r.topC); t("photo: no beard", r.beard === "none", r.beard);
  p = photo({ skin: [120, 76, 48], hair: null, eye: [40, 24, 18], top: [30, 80, 180], beard: 1 }); r = L.fromPhoto(p.im, p.face, L.starter("m", "adult")).av; t("photo: bald", r.hair === "bald", r.hair); t("photo: beard", r.beard === "full" || r.beard === "short", r.beard); t("photo: dark skin", lum(r.skin) < .45, r.skin);
  p = photo({ skin: [236, 188, 150], hair: [225, 190, 120], eye: [70, 140, 90], top: [255, 255, 255] }); r = L.fromPhoto(p.im, p.face, L.starter("m", "teen")).av; t("photo: short blond", /short|crop|shaggy/.test(r.hair) && lum(r.hairC) > .6, [r.hair, r.hairC]); const f = L.findFace(p.im); t("photo: face found", f.sure && Math.abs(f.cx - 150) < 25 && Math.abs(f.cy - 160) < 45 && Math.abs(f.rx - 60) < 25, f); }
function lum(h) { return A.util.lum(h); } function dist(a, b) { let s = 0; for (let i = 1; i < 7; i += 2) s += Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16)); return s; }

/* village and backup */
{ const v = L.newVillage(); t("village starts with houses", v.objs.filter((o) => o.k === "house").length === 3); const h = v.objs[0].id; v.rooms[h] = L.newRoom(); v.rooms.zzz = L.newRoom(); v.objs.push({ k: "person", code, x: 500, y: 800 }, { k: "evil", x: 1 }, { k: "item", t: "<img>", x: 1, y: 1 }, { k: "person", code: "nope", x: 1, y: 1 });
  const c = L.cleanVillage(JSON.parse(JSON.stringify(v))); t("village: bad things dropped", c.objs.length === L.newVillage().objs.length + 1, c.objs.length); t("village: room of a missing house dropped", Object.keys(c.rooms).join() === h); t("village: stable", JSON.stringify(L.cleanVillage(c)) === JSON.stringify(c));
  const store = { cur: "a", list: [{ id: "a", t: 5, av: full }] }, b = L.readBackup(L.backup(store, c, [{ id: "f1", t: 2, av: A.defaults() }])); t("backup comes back", b && b.list.length === 1 && A.encode(b.list[0].av) === code && b.friends.length === 1 && b.village.objs.length === c.objs.length); t("not a backup", L.readBackup("{}") === null && L.readBackup("x") === null);
  t("merge keeps the newer", L.merge([{ id: "a", t: 1, av: 1 }, { id: "b", t: 9, av: 2 }], [{ id: "a", t: 4, av: 3 }]).map((x) => x.id + x.av).join() === "b2,a3"); }
{ const r = L.describe("Girl with a red sports car and a golden retriever").av, n = parseInt(r.carC.slice(1), 16); t("words: golden retriever does not paint the car", r.pet !== "none" && (n >> 16) > 150 && (n >> 8 & 255) < 110, [r.pet, r.carC]); }
/* the village: every house, garden thing, piece of furniture, sky and ground draws */
{ w.MESAvatarLib = L; vm.runInContext(fs.readFileSync(path.join(here, "avatar/scene.js"), "utf8"), w); const S = w.MESAvatarScene, av = A.defaults();
  for (const [k, l] of [["house", S.HOUSE], ["item", S.ITEM], ["furn", S.FURN]]) for (const d of l) { let e = ""; depth = 0; try { S.thumb(ctx, k, d.id, 90); S.draw(ctx, { k, t: d.id, x: 400, y: 760, s: 1 }, av, k === "furn"); S.draw(ctx, { k, t: d.id, x: 400, y: 760, s: 2, f: 1, c: "#112233", c2: "#ffffff", c3: "#ff0000" }, av, k === "furn"); } catch (x) { e = x.message; } t("scene " + k + ":" + d.id, !e && depth === 0, e || depth); }
  for (const sky in S.SKY) for (const ground in S.GROUND) { let e = ""; depth = 0; try { const v = L.newVillage(); v.sky = sky; v.ground = ground; S.village(ctx, L.cleanVillage(v)); S.weather(ctx, v, 5); } catch (x) { e = x.message; } t("scene " + sky + "/" + ground, !e && depth === 0, e || depth); }
  let e = ""; try { S.room(ctx, L.newRoom()); for (const k of ["person", "pet", "car"]) { S.draw(ctx, { k, x: 300, y: 800, s: 1 }, av, false); S.draw(ctx, { k, x: 300, y: 800, s: 1 }, av, true); } } catch (x) { e = x.message; } t("scene room, person, pet, car", !e, e); }
console.log(ok + " ok, " + bad + " failed"); process.exit(bad ? 1 : 0);
