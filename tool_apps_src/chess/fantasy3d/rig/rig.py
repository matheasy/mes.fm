"""Rig the Fantasy armies 3D chess figures: skeleton from specs.py, skin weights from geodesic distances over the welded mesh,
written as a skinned GLB (normalised: height 1, feet at y = 0) to mes.fm/chess/img/fantasy3d-rig/<key>.glb. The animations are
made in the page (view3d.js) from the bone names, so the files hold no clips. Needs numpy scipy pillow (venv ~/.cache/mes-rig-venv).
Usage: python rig.py [keys...] [--preview DIR]"""
import sys, os, io, json, struct, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__)); from specs import SPECS
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
SRC = REPO + "/mes.fm/chess/img/fantasy3d/"; OUT = REPO + "/mes.fm/chess/img/fantasy3d-rig/"

def read_glb(path):
    buf = open(path, "rb").read(); jl = struct.unpack_from("<I", buf, 12)[0]; j = json.loads(buf[20:20 + jl]); b0 = 20 + jl + 8
    def acc(i):
        a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; o = b0 + v.get("byteOffset", 0) + a.get("byteOffset", 0)
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]; dt = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]]
        return np.frombuffer(buf, dtype=dt, count=a["count"] * n, offset=o).reshape(-1, n) if n > 1 else np.frombuffer(buf, dtype=dt, count=a["count"], offset=o)
    pr = j["meshes"][0]["primitives"][0]
    pos = acc(pr["attributes"]["POSITION"]).astype(np.float64); uv = acc(pr["attributes"]["TEXCOORD_0"]).astype(np.float32); idx = acc(pr["indices"]).astype(np.int64)
    mt = j["materials"][pr["material"]]; ti = mt["pbrMetallicRoughness"]["baseColorTexture"]["index"]; im = j["images"][j["textures"][ti]["source"]]
    v = j["bufferViews"][im["bufferView"]]; img = Image.open(io.BytesIO(buf[b0 + v.get("byteOffset", 0): b0 + v.get("byteOffset", 0) + v["byteLength"]])).convert("RGB")
    return pos, uv, idx.reshape(-1, 3), img

def seg_dist(p, a, b):
    ab = b - a; t = np.clip(((p - a) @ ab) / max(1e-9, ab @ ab), 0, 1); return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)

def rig(key):
    sp = SPECS[key]; pos, uv, faces, img = read_glb(SRC + key + ".glb")
    mn, mx = pos.min(0), pos.max(0); s = 1 / (mx[1] - mn[1])
    v = (pos - [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2]) * s
    # weld (the mesh is split along UV seams), build the edge graph
    q = np.round(v / 2e-4).astype(np.int64); _, wid, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    W = v[wid]; F = inv[faces]; n = len(W)
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); L = np.linalg.norm(W[e[:, 0]] - W[e[:, 1]], axis=1) + 1e-6
    G = coo_matrix((np.concatenate([L, L]), (np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]]))), shape=(n, n)).tocsr()
    tree2 = cKDTree(W[:, :2])
    def z_at(x, y):
        ids = tree2.query_ball_point([x, y], 0.03)
        if not ids: ids = [tree2.query([x, y])[1]]
        zs = W[ids, 2]; return float((np.percentile(zs, 20) + np.percentile(zs, 80)) / 2)
    names = ["root"] + [b[0] for b in sp["bones"]]; parent = {b[0]: b[1] for b in sp["bones"]}
    heads = {"root": np.zeros(3)}; tails = {}
    for nm, par, h, t in sp["bones"]:
        heads[nm] = np.array([h[0], h[1], z_at(*h)]); tails[nm] = np.array([t[0], t[1], z_at(*t)])
    R_ = sp.get("radius", {})
    def allowed(nm, eu, a, b):
        x, y = W[:, 0], W[:, 1]
        if nm in ("hips", "spine", "chest", "horse"): return np.ones(n, bool)
        if nm in ("handR", "handL"):   # the hand also takes what it holds (sword, staff, shield): out from the shoulder
            sx = heads["arm" + nm[-1]][0]; side = (x < sx + 0.03) if nm == "handR" else (x > sx - 0.05)
            r = R_.get(nm, 0.75 if nm == "handR" else 0.0)   # how far what the hand holds reaches (0 = an empty hand)
            return (eu < 0.08) | ((eu < r) & side)
        if nm == "rider": return (eu < 0.12) | ((y > 0.5) & (x < 0.14))
        r = R_.get(nm, {"head": 0.12, "legR": 0.10, "legL": 0.10, "shinR": 0.10, "shinL": 0.10, "tail": 0.1, "hneck": 0.12, "hhead": 0.12}.get(nm, 0.07))
        return eu < r
    tree = cKDTree(W); base = sp["base"]; D = np.full((n, len(names)), np.inf)
    for bi, nm in enumerate(names[1:], 1):
        a, b = heads[nm], tails[nm]; pts = a + np.linspace(0, 1, 14)[:, None] * (b - a)
        seeds = sorted(set(int(i) for p in pts for i in tree.query(p, k=5)[1] if W[int(i), 1] > base + 0.005))
        g = dijkstra(G, indices=seeds, min_only=True)
        eu = seg_dist(W, a, b); g[~np.isfinite(g)] = eu[~np.isfinite(g)] + 0.25
        d = np.maximum(g, eu); ok = allowed(nm, eu, a, b)
        d[~ok] = np.inf; D[:, bi] = d
    dmin = D[:, 1:].min(1, keepdims=True); assert np.isfinite(dmin).all(); w = np.zeros_like(D); w[:, 1:] = np.exp(-(D[:, 1:] - dmin) / 0.012)
    # smooth over the mesh a few times (soft joints), then the base belongs to the root
    deg = np.asarray((G > 0).sum(1)).ravel() + 1; A = (G > 0).astype(np.float64)
    for _ in range(4): w = (w + A @ w) / deg[:, None]
    y = W[:, 1]; rb = np.clip((y - base) / 0.03, 0, 1)
    hb = [names.index(h) for h in ("handR", "handL") if h in names]; am = np.argmax(w, 1); held = np.isin(am, hb)
    for h in hb:   # what a hand holds (sword, staff, shield) is rigid: no blending with the body it passes close to
        a, b = heads[names[h]], tails[names[h]]; far = (am == h) & (seg_dist(W, a, b) > 0.06)
        w[far] = 0; w[far, h] = 1
    from scipy.sparse.csgraph import connected_components
    _, comp = connected_components(G, directed=False)
    for h in hb:   # loose scraps near the base that TRELLIS left (not touching the hand) stay on the base
        a, b = heads[names[h]], tails[names[h]]; dh = seg_dist(W, a, b)
        for c in np.unique(comp[am == h]):
            m = comp == c
            if dh[m].min() > 0.12 and W[m, 1].max() < 0.35: held[m] = False; rb[m] = 0
    up = held & (y > base + 0.03); low = held & ~up
    if up.any() and low.any():   # near the base only the column under a staff goes with the hand, not the base itself
        dxz = cKDTree(W[up][:, [0, 2]]).query(W[low][:, [0, 2]])[0]; li = np.where(low)[0]; held[li[dxz > 0.02]] = False
        w[li[dxz > 0.02], 1:] = 0; w[li[dxz > 0.02], names.index("hips") if "hips" in names else 1] = 1
    rb[held] = 1   # a staff resting on the base goes with the hand
    w[:, 1:] *= rb[:, None]; w[:, 0] = 1 - rb
    w /= w.sum(1, keepdims=True)
    top = np.argsort(-w, axis=1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= tw.sum(1, keepdims=True)
    wq = np.round(tw * 255).astype(np.int32); wq[:, 0] += 255 - wq.sum(1)
    J = top[inv].astype(np.uint8); WQ = wq[inv].astype(np.uint8)
    # tear the mesh where a held weapon touches something else (a staff on the base, a sword against a leg): every triangle
    # follows one side only, so moving the arm never stretches a sheet between the weapon and the body
    v32 = v.astype(np.float32); uv = uv.copy(); faces = faces.copy()
    hw = np.zeros(len(v)); 
    for k in range(4): hw += np.where(np.isin(J[:, k], hb), WQ[:, k], 0) / 255.
    rigid = hw > 0.99
    fr = rigid[faces]; mixed = fr.any(1) & ~fr.all(1)
    extra_v, extra_uv, extra_J, extra_W = [], [], [], []; nv = len(v)
    for fi in np.where(mixed)[0]:
        tri = faces[fi]; own_hand = fr[fi].sum() >= 2
        src = tri[fr[fi]][0] if own_hand else tri[~fr[fi]][0]
        for c in range(3):
            vi = tri[c]
            if rigid[vi] == own_hand: continue
            extra_v.append(v32[vi]); extra_uv.append(uv[vi]); extra_J.append(J[src]); extra_W.append(WQ[src]); faces[fi, c] = nv; nv += 1
    if extra_v:
        v32 = np.concatenate([v32, extra_v]); uv = np.concatenate([uv, extra_uv]); J = np.concatenate([J, extra_J]); WQ = np.concatenate([WQ, extra_W])
    v = v32
    return dict(key=key, v=v.astype(np.float32), uv=uv, faces=faces, img=img, names=names, parent=parent, heads=heads, tails=tails,
                J=J, WQ=WQ, kind=sp["kind"], fwd=sp["fwd"], base=base)

def write_glb(R, path):
    v, uv, f = R["v"], R["uv"], R["faces"]; names = R["names"]; heads = R["heads"]
    jb = io.BytesIO(); R["img"].save(jb, "JPEG", quality=82, optimize=True); jpg = jb.getvalue()
    idx = f.astype(np.uint16 if len(v) < 65536 else np.uint32).ravel()
    ibm = np.zeros((len(names), 16), np.float32)
    for i, nm in enumerate(names): m = np.eye(4, dtype=np.float32); m[:3, 3] = -heads[nm]; ibm[i] = m.T.ravel()
    parts = [v.tobytes(), uv.tobytes(), R["J"].tobytes(), R["WQ"].tobytes(), idx.tobytes(), ibm.tobytes(), jpg]
    bin_ = b""; views = []
    for p in parts:
        while len(bin_) % 4: bin_ += b"\0"
        views.append({"buffer": 0, "byteOffset": len(bin_), "byteLength": len(p)}); bin_ += p
    while len(bin_) % 4: bin_ += b"\0"
    acc = [{"bufferView": 0, "componentType": 5126, "count": len(v), "type": "VEC3", "min": v.min(0).tolist(), "max": v.max(0).tolist()},
           {"bufferView": 1, "componentType": 5126, "count": len(v), "type": "VEC2"},
           {"bufferView": 2, "componentType": 5121, "count": len(v), "type": "VEC4"},
           {"bufferView": 3, "componentType": 5121, "normalized": True, "count": len(v), "type": "VEC4"},
           {"bufferView": 4, "componentType": 5123 if idx.dtype == np.uint16 else 5125, "count": len(idx), "type": "SCALAR"},
           {"bufferView": 5, "componentType": 5126, "count": len(names), "type": "MAT4"}]
    nodes = [{"name": "figure", "mesh": 0, "skin": 0}]
    for nm in names:
        par = R["parent"].get(nm); t = heads[nm] - (heads[par] if par else 0)
        nodes.append({"name": nm, "translation": [float(x) for x in t]})
    for i, nm in enumerate(names):
        ch = [j + 1 for j, c in enumerate(names) if R["parent"].get(c) == nm]
        if ch: nodes[i + 1]["children"] = ch
    tails = {nm: [round(float(x), 4) for x in R["tails"][nm]] for nm in R["tails"]}
    js = {"asset": {"version": "2.0", "generator": "mes.fm chess rig.py", "extras": {"kind": R["kind"], "fwd": R["fwd"], "base": R["base"], "tails": tails}},
          "scene": 0, "scenes": [{"nodes": [0, 1]}], "nodes": nodes,
          "skins": [{"joints": list(range(1, len(names) + 1)), "inverseBindMatrices": 5, "skeleton": 1}],
          "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "TEXCOORD_0": 1, "JOINTS_0": 2, "WEIGHTS_0": 3}, "indices": 4, "material": 0}]}],
          "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.05, "roughnessFactor": 0.75}}],
          "textures": [{"source": 0}], "images": [{"bufferView": 6, "mimeType": "image/jpeg"}],
          "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(bin_)}]}
    jj = json.dumps(js, separators=(",", ":")).encode()
    while len(jj) % 4: jj += b" "
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(jj) + 8 + len(bin_)) + struct.pack("<II", len(jj), 0x4E4F534A) + jj + struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out); return len(out)

if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]; keys = args or list(SPECS)
    os.makedirs(OUT, exist_ok=True)
    for k in keys:
        R = rig(k); sz = write_glb(R, OUT + k + ".glb"); print(k, len(R["v"]), "verts", len(R["names"]), "bones", sz // 1024, "KB")
        if "--preview" in sys.argv:
            import preview; preview.weights(R, "/private/tmp/claude-501/s/698430710926/scratchpad/rig/")
