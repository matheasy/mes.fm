#!/usr/bin/env python3
"""Map data of mes.fm/vancouver-train-ride: raw open data -> mes.fm/vancouver-train-ride/data/route.json.
  python3 build_train_ride_data.py --raw=<folder> --download   fetch the raw files that are missing (Overpass, AWS terrain tiles)
  python3 build_train_ride_data.py --raw=<folder> --apply      build (needs numpy + pillow)
Sources: OpenStreetMap (ODbL, credit on the page), Terrain Tiles on AWS (credit on the page). Station times come from TransLink's
GTFS file and live in tool_apps_src/vancouver-train-ride/lib.js, not here. See claude-notes/vancouver-train-ride.md."""
import sys, os, json, math, base64, urllib.request, urllib.parse
A = dict(a[2:].split("=", 1) if "=" in a else (a[2:], "1") for a in sys.argv[1:] if a.startswith("--"))
RAW = A.get("raw") or sys.exit(__doc__); OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mes.fm/vancouver-train-ride/data/route.json")
LINE, BACK = 207813, 5881297                       # the two directions of the line in OpenStreetMap
LAT0, LON0, KX, KZ = 49.24, -122.985, 111320 * math.cos(math.radians(49.24)), 111200
BB = "49.165,-123.17,49.335,-122.80"
xy = lambda la, lo: ((lo - LON0) * KX, -(la - LAT0) * KZ)      # metres: x east, z south
def raw(n): return json.load(open(os.path.join(RAW, n + ".json")))["elements"]

# ---------- download ----------
def tiles():
    def t(la, lo, z): n = 2 ** z; return int((lo + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n)
    for z, (a, b, c, d) in {12: (49.16, -123.18, 49.34, -122.79), 9: (49.0, -123.75, 49.85, -121.9)}.items():
        x0, y1 = t(a, b, z); x1, y0 = t(c, d, z)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1): yield z, x, y
def download():
    def ask(n, q):
        p = os.path.join(RAW, n + ".json")
        if os.path.exists(p): return
        r = urllib.request.Request("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "osm-data-build/1.0"})
        open(p, "wb").write(urllib.request.urlopen(r, timeout=180).read()); print(n)
    ask("q1", f"[out:json][timeout:100];relation(id:{LINE},{BACK})->.r;(.r;way(r.r);node(r.r););out geom;")
    ask("q2", '[out:json][timeout:110];way["name"="SkyTrain Expo Line"](49.17,-123.12,49.29,-122.83)->.t;way(around.t:170)["building"];out tags geom;')
    ask("q3", '[out:json][timeout:100];(way["building"]["height"](if:number(t["height"])>45)(%s);way["building"]["building:levels"](if:number(t["building:levels"])>15)(%s););out tags geom;' % (BB, BB))
    L = ",".join("%.5f,%.5f" % p for p in thin(180))
    ask("q5", f'[out:json][timeout:170];(way(around:160,{L})[highway~"^(residential|unclassified|tertiary)$"];way(around:450,{L})[highway~"^(motorway|trunk|primary|secondary|motorway_link|trunk_link)$"];);out tags geom qt;')
    ask("q6", f"[out:json][timeout:170][bbox:{BB}];(way[natural=water];way[natural=coastline];);out tags geom qt;")
    ask("q7", f'[out:json][timeout:170][bbox:{BB}];(way[leisure~"^(park|golf_course|nature_reserve)$"];way[natural=wood];way[landuse~"^(industrial|commercial|retail|railway|cemetery|forest)$"];);out tags geom qt;')
    ask("q9", f"[out:json][timeout:100][bbox:{BB}];relation[natural=water];out geom qt;")
    ask("q10", f'[out:json][timeout:100][bbox:{BB}];(relation[leisure~"^(park|golf_course|nature_reserve)$"];relation[natural=wood];relation[landuse~"^(industrial|commercial|forest)$"];);out geom qt;')
    ids = {"way": set(), "relation": set()}
    for e in raw("q1"):
        if e["id"] in (LINE, BACK) and e["type"] == "relation":
            for m in e["members"]:
                if m["role"].startswith("platform"): ids[m["type"]].add(str(m["ref"]))
    ask("q8", "[out:json][timeout:60];(way(id:%s);relation(id:%s););out geom;" % (",".join(ids["way"]), ",".join(ids["relation"])))
    os.makedirs(os.path.join(RAW, "dem"), exist_ok=True)
    for t in tiles():
        p = os.path.join(RAW, "dem", "%d_%d_%d.png" % t)
        if not os.path.exists(p): open(p, "wb").write(urllib.request.urlopen("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png" % t, timeout=60).read())
def thin(d):
    r = next(e for e in raw("q1") if e["type"] == "relation" and e["id"] == LINE); o = []
    for m in r["members"]:
        if m["type"] == "way" and m["role"] == "":
            for p in m["geometry"]:
                if p["lon"] > -123.114 and (not o or math.hypot((p["lat"] - o[-1][0]) * KZ, (p["lon"] - o[-1][1]) * KX) > d): o.append((p["lat"], p["lon"]))
    return o
if "download" in A: download()
if "apply" not in A: sys.exit()

import numpy as np
from PIL import Image, ImageDraw

# ---------- ground heights ----------
class Dem:
    def __init__(s, z):
        T = [t for t in tiles() if t[0] == z]; s.z = z; s.x0 = min(t[1] for t in T); s.y0 = min(t[2] for t in T)
        s.a = np.zeros(((max(t[2] for t in T) - s.y0 + 1) * 256, (max(t[1] for t in T) - s.x0 + 1) * 256))
        for _, x, y in T:
            p = np.asarray(Image.open(os.path.join(RAW, "dem", "%d_%d_%d.png" % (z, x, y))).convert("RGB")).astype(float)
            s.a[(y - s.y0) * 256:(y - s.y0 + 1) * 256, (x - s.x0) * 256:(x - s.x0 + 1) * 256] = p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
        s.a = np.maximum(s.a, 0)
    def at(s, x, z):
        la = LAT0 - np.asarray(z) / KZ; lo = LON0 + np.asarray(x) / KX; n = 2 ** s.z * 256
        u = (lo + 180) / 360 * n - s.x0 * 256 - .5; v = (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n - s.y0 * 256 - .5
        u = np.clip(u, 0, s.a.shape[1] - 1.001); v = np.clip(v, 0, s.a.shape[0] - 1.001); i = u.astype(int); j = v.astype(int); f = u - i; g = v - j
        return (s.a[j, i] * (1 - f) + s.a[j, i + 1] * f) * (1 - g) + (s.a[j + 1, i] * (1 - f) + s.a[j + 1, i + 1] * f) * g
near, far = Dem(12), Dem(9)
def blur(a, sig):
    k = np.exp(-.5 * (np.arange(-int(3 * sig) - 1, int(3 * sig) + 2) / sig) ** 2); k /= k.sum(); r = len(k) // 2
    f = lambda v: np.convolve(np.pad(v, r, mode="edge"), k, "valid")
    return np.apply_along_axis(f, 0, np.apply_along_axis(f, 1, a)) if a.ndim == 2 else f(a)
b64 = lambda a: base64.b64encode(a.tobytes()).decode()

# near grid: 100 m heights (quarter metres), 50 m land classes
X0, Z0, NX, NZ, D = -13500, -10600, 270, 190, 100
gx, gz = np.meshgrid(X0 + np.arange(NX + 1) * D, Z0 + np.arange(NZ + 1) * D)
H = blur(near.at(gx, gz), .6)
def ground(x, z):
    u = (np.asarray(x) - X0) / D; v = (np.asarray(z) - Z0) / D; i = np.clip(u.astype(int), 0, NX - 1); j = np.clip(v.astype(int), 0, NZ - 1); f = u - i; g = v - j
    return (H[j, i] * (1 - f) + H[j, i + 1] * f) * (1 - g) + (H[j + 1, i] * (1 - f) + H[j + 1, i + 1] * f) * g

# ---------- track ----------
E1 = raw("q1"); way = {e["id"]: e.get("tags", {}) for e in E1 if e["type"] == "way"}; node = {e["id"]: e.get("tags", {}) for e in E1 if e["type"] == "node"}
def line(i):
    r = next(e for e in E1 if e["type"] == "relation" and e["id"] == i); P = []; T = []; st = []
    for m in r["members"]:
        if m["type"] == "way" and m["role"] == "":
            g = [xy(p["lat"], p["lon"]) for p in m["geometry"]]
            if P and math.dist(g[0], P[-1]) > 1 and math.dist(g[-1], P[-1]) < 1: g = g[::-1]
            if P and math.dist(g[0], P[-1]) < 1: g = g[1:]
            P += g; T += [way.get(m["ref"], {})] * len(g)
        elif m["role"].startswith("stop"): st.append((node.get(m["ref"], {}).get("name"), xy(m["lat"], m["lon"])))
    return np.array(P), T, st
P, T, stops = line(LINE); Q, _, _ = line(BACK)
c = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; STEP = 10
S = np.arange(0, c[-1], STEP); tx = blur(np.interp(S, c, P[:, 0]), 1.3); tz = blur(np.interp(S, c, P[:, 1]), 1.3)
ti = np.clip(np.searchsorted(c, S), 0, len(T) - 1)
ux = np.gradient(tx); uz = np.gradient(tz); L = np.hypot(ux, uz); ux /= L; uz /= L
def lateral(px, pz):      # nearest track sample: index, metres along, metres to the right of travel
    d = (tx - px) ** 2 + (tz - pz) ** 2; i = int(d.argmin()); ax, az = px - tx[i], pz - tz[i]
    return i, S[i] + ax * ux[i] + az * uz[i], -ax * uz[i] + az * ux[i]
qc = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]; qs = np.arange(0, qc[-1], 5); qx = np.interp(qs, qc, Q[:, 0]); qz = np.interp(qs, qc, Q[:, 1])
opp = np.zeros(len(S))
for i in range(len(S)):
    d = np.hypot(qx - tx[i], qz - tz[i]); k = int(d.argmin()); opp[i] = min(-3.0, max(-16, -(qx[k] - tx[i]) * uz[i] + (qz[k] - tz[i]) * ux[i])) if d[k] < 30 else -4
opp = blur(opp, 2)
# kind: 0 ground, 1 raised, 2 tunnel
tun = lambda t: t.get("tunnel") not in (None, "no", "building_passage", "covered")
kind = np.array([2 if tun(T[i]) else 1 if T[i].get("bridge") not in (None, "no") else 0 for i in ti])
e = np.flatnonzero(np.diff(kind)) + 1; e = np.r_[0, e, len(kind)]
for a, b in zip(e, e[1:]):                         # a few metres under a road or a house are not a tunnel
    if kind[a] == 2 and (b - a) * STEP < 70: kind[a:b] = kind[a - 1]
print("tunnels", [(int(S[a]), int(S[b - 1])) for a, b in zip(e, e[1:]) if kind[a] == 2])
def speed(i):
    try: return int(T[i].get("maxspeed", "80").split()[0])
    except ValueError: return 80
vmax = np.array([speed(i) for i in ti])
stn = [(n, lateral(*p)) for n, p in stops]; at = {n: s[1] for n, s in stn}
s0, s1 = at["Surrey Central"] - 420, at["Stadium–Chinatown"] + 330
sky = (5905, 6805)                                 # the cable-stayed bridge over the Fraser
g = ground(tx, tz); G = blur(g, 4); want = np.where(kind == 1, G + 9.5, np.where(kind == 2, G - 8.0, G + .6)); w = np.where(kind == 1, .25, np.where(kind == 2, .5, 1.5))
mid = (S > sky[0] + 200) & (S < sky[1] - 230); want[mid] = 49; w[mid] = 6
end = (S > sky[0] - 700) & (S < sky[0] + 200) | (S >= sky[1] - 230) & (S < sky[1] + 60); w[end] = .02
n = len(S); D2 = np.zeros((n, n)); r = np.arange(1, n - 1); D2[r, r - 1] = 1; D2[r, r] = -2; D2[r, r + 1] = 1
D1 = np.zeros((n, n)); r = np.arange(n); D1[r[1:], r[1:]] = 1; D1[r[1:], r[1:] - 1] = -1; extra = np.zeros(n)
for _, (_, s, _) in stn: extra[(S > s - 60) & (S < s + 60)] = 60      # stations are level
y = np.linalg.solve(np.diag(w) + 3000 * D2.T @ D2 + D1.T @ np.diag(14 + extra) @ D1, w * want)
sl = np.gradient(y) / STEP; I = (S >= s0) & (S <= s1)
print("steepest %.1f%% / %.1f%%, bridge top %.0f m" % (100 * sl[I].max(), 100 * sl[I].min(), y[mid].max()), "lowest clearance on raised track %.1f m" % (y - g)[I & (kind == 1)].min())
R = np.abs(np.gradient(np.unwrap(np.arctan2(uz, ux)))) / STEP; print("tightest curve %.0f m" % (1 / R[I].max()))
# speed limit also from the curve (1 m/s2 sideways with some banking)
vmax = np.minimum(vmax, np.maximum(30, np.sqrt(1.35 / np.maximum(blur(R, 2), 1e-5)) * 3.6))

# ---------- stations ----------
plat = {}
for e in raw("q8"):
    q = [lateral(*xy(p["lat"], p["lon"])) for p in (e["geometry"] if "geometry" in e else [p for m in e.get("members", []) for p in m.get("geometry", [])])]
    for nme, (_, s, _) in stn:
        if q and min(abs(k[1] - s) for k in q) < 40 and min(abs(k[2]) for k in q) < 12:      # from, to, left edge, right edge
            plat.setdefault(nme, []).append([float(round(v, 1)) for v in (min(k[1] for k in q) - s0, max(k[1] for k in q) - s0, min(k[2] for k in q), max(k[2] for k in q))])
ST = [dict(n=nme, s=float(round(s - s0, 1)), p=plat.get(nme, [])) for nme, (_, s, _) in stn if s0 < s < s1]
print([(s["n"], s["s"], s["p"]) for s in ST])

# ---------- land classes: 0 homes, 1 trees and parks, 2 works, shops and offices, 3 sea and river, 4 lakes ----------
M = 4; W, HH = NX * 2, NZ * 2; big = Image.new("L", (W * M, HH * M), 0); dr = ImageDraw.Draw(big); px = lambda x, z: ((x - X0) / 50 * M, (z - Z0) / 50 * M)
def rings(e):
    if e["type"] == "way": yield [px(*xy(p["lat"], p["lon"])) for p in e["geometry"]], "outer"; return
    for role in ("outer", "inner"):
        W_ = [[px(*xy(p["lat"], p["lon"])) for p in m["geometry"]] for m in e.get("members", []) if m["type"] == "way" and m["role"] == role and "geometry" in m]
        while W_:
            r = W_.pop(0); go = True
            while go and math.dist(r[0], r[-1]) > .01:
                go = False
                for k, q in enumerate(W_):
                    if math.dist(q[0], r[-1]) < .01: r = r + q[1:]
                    elif math.dist(q[-1], r[-1]) < .01: r = r + q[::-1][1:]
                    else: continue
                    W_.pop(k); go = True; break
            yield r, role
def paint(E, v):
    for e in E:
        R_ = list(rings(e)); m = Image.new("1", big.size, 0) if any(q[1] == "inner" for q in R_) else None
        for r, role in R_:
            if len(r) > 2: ImageDraw.Draw(m).polygon(r, fill=role == "outer") if m else dr.polygon(r, fill=v)
        if m: big.paste(v, (0, 0), m)
L7 = raw("q7") + raw("q10"); wk = lambda e: e["tags"].get("landuse") in ("industrial", "commercial", "retail", "railway")
paint([e for e in L7 if wk(e)], 2); paint([e for e in L7 if not wk(e)], 1)
sea = Image.new("L", big.size, 0); ds = ImageDraw.Draw(sea)
ty, tzz = np.mgrid[0:HH * M, 0:W * M]                # the coastline has gaps at the map edge: water never climbs above 1.5 m
sea.paste(128, (0, 0), Image.fromarray(near.at(X0 + (tzz + .5) * 50 / M, Z0 + (ty + .5) * 50 / M) > 1.5))
for e in raw("q9"):                                # river mouths close the coastline
    for q, _ in rings(e):
        if len(q) > 2: ds.polygon(q, fill=128)
for e in raw("q6"):
    if e["tags"].get("natural") == "coastline": ds.line([px(*xy(p["lat"], p["lon"])) for p in e["geometry"]], fill=128, width=2)
for la, lo in [(49.30, -123.155), (49.295, -123.06), (49.30, -122.97), (49.273, -123.115), (49.326, -122.93)]:
    q = tuple(int(v) for v in px(*xy(la, lo)))
    if sea.getpixel(q) == 0: ImageDraw.floodfill(sea, q, 255)
sa = np.asarray(sea) == 255; print("sea share %.2f" % sa.mean()); big.paste(3, (0, 0), Image.fromarray(sa)); dr = ImageDraw.Draw(big)
paint([e for e in raw("q6") if e["tags"].get("natural") == "water"] + raw("q9"), 3)
a = np.asarray(big).reshape(HH, M, W, M).transpose(0, 2, 1, 3).reshape(HH, W, -1); cls = np.stack([(a == k).sum(2) for k in range(4)], 2).argmax(2).astype(np.uint8)
zz, xx = np.mgrid[0:HH, 0:W]; low = near.at(X0 + (xx + .5) * 50, Z0 + (zz + .5) * 50); lab = np.where(cls == 3, np.arange(cls.size).reshape(cls.shape) + 1, 0)
while True:                                        # join water cells into bodies; a body that never comes down to sea level is a lake
    m = lab.copy()
    for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)): m = np.maximum(m, np.roll(lab, sh, ax))
    m = np.where(cls == 3, m, 0)
    if (m == lab).all(): break
    lab = m
lakes = np.zeros_like(cls, bool)
for i in np.unique(lab[lab > 0]):
    q = lab == i
    if low[q].min() > 2.5 or np.median(low[q]) > 8: lakes |= q
wat = np.round((a == 3).mean(2) * 15).astype(np.uint8); nl = lakes.copy()
for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)): nl |= np.roll(lakes, sh, ax)
wat[nl] = 0; cls[lakes] = 4; print("lakes", lakes.sum()); print("land classes", np.bincount(cls.ravel()) / cls.size)

# ---------- buildings and roads, only where the train can see them ----------
def simp(p, tol):
    if len(p) < 3: return p
    a_, b_ = np.array(p[0]), np.array(p[-1]); d = b_ - a_; l = math.hypot(*d); q = np.array(p[1:-1]) - a_
    e = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / l if l > .01 else np.hypot(*q.T); k = int(e.argmax())
    return [p[0], p[-1]] if e[k] < tol else simp(p[:k + 2], tol)[:-1] + simp(p[k + 1:], tol)
def num(v):
    try: return float(str(v).split()[0].split(";")[0].replace("m", ""))
    except (ValueError, IndexError): return 0
B = []; seen = set(); cut = 0; lo_, hi_ = int(s0 / STEP), int(s1 / STEP)
for e in raw("q2") + raw("q3"):
    t = e["tags"]; b = t["building"]
    if e["id"] in seen or b in ("roof", "train_station", "construction", "service", "bridge") or t.get("location") == "underground" or t.get("layer", "0").startswith("-"): continue
    seen.add(e["id"]); p = [xy(q["lat"], q["lon"]) for q in e["geometry"]]
    if len(p) < 4: continue
    p = np.array(p); cx, cz = p.mean(0); dd = np.hypot(tx - cx, tz - cz); k = int(dd.argmin())
    if k < lo_ - 40 or k > hi_ + 60: continue
    ar = abs(np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])) / 2; lv = num(t.get("building:levels")); h = num(t.get("height"))
    if ar < 18 or b in ("garage", "shed", "garages", "carport") and ar < 60 and dd[k] > 45: continue
    if not h: h = lv * (3.9 if b in ("office", "commercial") else 3.0) + 1.5 if lv else 3 if b in ("garage", "shed", "carport") else 9 if b in ("industrial", "warehouse", "retail", "commercial") else 13 if b in ("apartments", "office", "hotel", "hospital") else 7 if ar < 260 else 9
    kd = 0 if b in ("detached", "house", "semidetached_house", "garage", "shed", "terrace") or b in ("yes", "residential") and ar < 260 and h < 9 else 2 if b in ("industrial", "warehouse") or b == "yes" and h < 10 else 3 if b in ("office", "commercial", "hotel", "retail") else 1
    # nothing may stand on the track
    q = p[None, :-1] * (1 - np.linspace(0, 1, 12)[:, None, None]) + p[None, 1:] * np.linspace(0, 1, 12)[:, None, None]; q = q.reshape(-1, 2); w_ = slice(max(0, k - 25), k + 25)
    ox = tx[w_, None] - uz[w_, None] * np.array([0, .5, 1]) * opp[w_, None]; oz = tz[w_, None] + ux[w_, None] * np.array([0, .5, 1]) * opp[w_, None]
    dm = np.hypot(q[:, 0, None] - ox.ravel(), q[:, 1, None] - oz.ravel()).min()
    if dm < 4.6 and kind[k] != 2: cut += 1; continue
    s_ = simp([tuple(v) for v in p], 1.2 if dd[k] < 400 else 3)
    if len(s_) < 4: continue
    s_ = [(round(v[0] * 2), round(v[1] * 2)) for v in s_[:-1]]; o = [kd, round(h * 2), s_[0][0], s_[0][1]]
    for u_, v in zip(s_, s_[1:]): o += [v[0] - u_[0], v[1] - u_[1]]
    B.append((k, o))
B.sort(key=lambda b: b[0]); print(len(B), "buildings,", cut, "left out on the track, tallest", max(b[1][1] for b in B) / 2)
RD = []; wid = dict(motorway=15, trunk=14, primary=13, secondary=12, tertiary=10, unclassified=8, residential=8, motorway_link=7, trunk_link=7)
for e in raw("q5"):
    t = e["tags"]; p = [xy(q["lat"], q["lon"]) for q in e["geometry"]]; k = min(lateral(*q)[0] for q in p[::3])
    if t.get("tunnel") not in (None, "no") or k < lo_ - 40 or k > hi_ + 40: continue
    s_ = [(round(v[0]), round(v[1])) for v in simp(p, 1)]; o = [wid[t["highway"]] - (3 if t.get("oneway") == "yes" and t["highway"] not in ("motorway", "motorway_link", "trunk_link") else 0), 1 if t.get("bridge") not in (None, "no") else 0, s_[0][0], s_[0][1]]
    for u_, v in zip(s_, s_[1:]): o += [v[0] - u_[0], v[1] - u_[1]]
    RD.append((k, o))
RD.sort(key=lambda b: b[0])

# ---------- mountains: 600 m grid ----------
FX0, FZ0, FD, FNX, FNZ = -42000, -55000, 700, 150, 95
fx, fz = np.meshgrid(FX0 + np.arange(FNX + 1) * FD, FZ0 + np.arange(FNZ + 1) * FD)
F = np.max([far.at(fx + a_, fz + b_) for a_ in (-180, 180) for b_ in (-180, 180)], 0) * .5 + far.at(fx, fz) * .5      # keep the peaks
I = np.arange(int(s0 // STEP), int(s1 // STEP) + 1)
dl = lambda v: [int(v[0])] + [int(q) for q in np.diff(v.astype(int))]
def dg(a): a = a.astype(np.int64); return np.diff(a, axis=1, prepend=0)        # each row as steps: packs far better
def b16(a): d = dg(a).astype("<i2").ravel(); return b64(np.concatenate([(d & 255).astype(np.uint8), (d >> 8 & 255).astype(np.uint8)]))
s_shift = I[0] * STEP - s0
for s in ST:
    s["s"] = round(s["s"] - s_shift, 1); s["p"] = [[round(p[0] - s_shift, 1), round(p[1] - s_shift, 1), p[2], p[3]] for p in s["p"]]
o = dict(src="OpenStreetMap contributors (ODbL); Terrain Tiles on AWS", step=STEP, x=dl(np.round(tx[I] * 10)), z=dl(np.round(tz[I] * 10)), y=dl(np.round(y[I] * 20)), opp=dl(np.round(-opp[I] * 10)),
         kind="".join(map(str, kind[I])), vmax=dl(np.round(vmax[I] / 5) * 5), st=ST, sky=[sky[0] - int(I[0]) * STEP, sky[1] - int(I[0]) * STEP],
         g=dict(x0=X0, z0=Z0, nx=NX, nz=NZ, d=D, h=b16(np.round(H * 4)), cls=b64(cls | wat << 4)), far=dict(x0=FX0, z0=FZ0, nx=FNX, nz=FNZ, d=FD, h=b16(np.round(F))),
         b=[b[1] for b in B], bi=dl(np.array([b[0] - I[0] for b in B])), r=[b[1] for b in RD], ri=dl(np.array([b[0] - I[0] for b in RD])))
os.makedirs(os.path.dirname(OUT), exist_ok=True); s = json.dumps(o, separators=(",", ":"), ensure_ascii=False); open(OUT, "w").write(s)
import gzip; print("route.json %d KB, packed %d KB; parts:" % (len(s) / 1024, len(gzip.compress(s.encode())) / 1024), {k: len(json.dumps(v, separators=(",", ":"))) // 1024 for k, v in o.items()}, "roads", len(RD), "km", len(I) * STEP / 1000)
if "map" in A:
    im = Image.fromarray(np.array([[206, 196, 180], [120, 160, 96], [176, 176, 184], [80, 130, 190], [90, 200, 230]], np.uint8)[cls]).resize((W * 2, HH * 2)); d = ImageDraw.Draw(im); d.line([((a_ - X0) / 25, (b_ - Z0) / 25) for a_, b_ in zip(tx, tz)], fill=(200, 20, 20), width=2); im.save(A["map"])
