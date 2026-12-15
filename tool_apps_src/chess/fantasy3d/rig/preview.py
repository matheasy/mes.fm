"""Pictures to check a rig: each triangle coloured by its strongest bone, and a test pose."""
import numpy as np, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
COLS = plt.cm.tab20(np.linspace(0, 1, 20))[:, :3]
def rotm(axis, a):
    axis = np.asarray(axis, float); axis /= np.linalg.norm(axis); x, y, z = axis; c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])
def pose(R, rots):
    names = R["names"]; H = R["heads"]; Mw = {}
    for nm in names:   # parents come before children in names
        par = R["parent"].get(nm); Rl = rots.get(nm, np.eye(3))
        if not par: Mw[nm] = (Rl, H[nm] - Rl @ H[nm]); continue
        Rp, tp = Mw[par]; Rw = Rp @ Rl; hw = Rp @ H[nm] + tp; Mw[nm] = (Rw, hw - Rw @ H[nm])
    v = R["v"].astype(float); out = np.zeros_like(v); w = R["WQ"] / 255.0
    for k in range(4):
        jj = R["J"][:, k]
        for bi, nm in enumerate(names):
            m = jj == bi
            if m.any(): Rw, t = Mw[nm]; out[m] += w[m, k, None] * (v[m] @ Rw.T + t)
    return out
def draw(ax, v, f, col, title, view=(0, 1, 2)):
    ix, iy, dz = view; tri = v[f]; d = tri[:, :, dz].mean(1); o = np.argsort(d)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    sh = np.abs(n[:, dz]) * 0.6 + 0.4
    ax.add_collection(PolyCollection(tri[o][:, :, [ix, iy]], facecolors=np.clip(col[o] * sh[o, None], 0, 1), edgecolors="none"))
    ax.set_xlim(-.55, .55); ax.set_ylim(-.02, 1.1); ax.set_aspect("equal"); ax.set_title(title, fontsize=8); ax.axis("off")
def weights(R, outdir):
    f = R["faces"]; jb = R["J"][:, 0]; col = COLS[jb[f[:, 0]] % 20]
    tex = np.asarray(R["img"]) / 255.; h, w_, _ = tex.shape; cu = R["uv"][f].mean(1)
    tc = tex[np.clip((cu[:, 1] * h).astype(int), 0, h - 1), np.clip((cu[:, 0] * w_).astype(int), 0, w_ - 1)]
    fig, ax = plt.subplots(1, 5, figsize=(20, 5))
    draw(ax[0], R["v"], f, col, R["key"] + " bones (front)"); draw(ax[1], R["v"], f, col, "side", (2, 1, 0))
    for i, nm in enumerate(R["names"]): ax[0].text(0.5, 1.05 - i * 0.05, nm, color=COLS[i % 20], fontsize=7, transform=ax[0].transData)
    if R["kind"] == "human":
        X = [1, 0, 0]
        p1 = {"legR": rotm(X, -0.6), "shinR": rotm(X, 0.7), "legL": rotm(X, 0.45), "armR": rotm(X, -1.2), "foreR": rotm(X, -0.6), "armL": rotm(X, 0.4), "chest": rotm(X, 0.15)}
        p2 = {"armR": rotm([0, 0, 1], -2.2), "foreR": rotm([0, 0, 1], 0.4), "spine": rotm(X, 0.25), "head": rotm([0, 1, 0], 0.5)}
    else:
        Z = [0, 0, 1]
        p1 = {"horse": rotm(Z, 0.25), "fleg": rotm(Z, 0.7), "fshin": rotm(Z, -0.8), "hneck": rotm(Z, 0.3), "tail": rotm(Z, -0.5)}
        p2 = {"rider": rotm(Z, -0.4), "rarm": rotm(Z, -1.4), "hhead": rotm(Z, -0.5), "hleg": rotm(Z, 0.3)}
    draw(ax[2], pose(R, p1), f, tc, "walk-ish pose (side)", (2, 1, 0) if R["kind"] == "human" else (0, 1, 2))
    draw(ax[3], pose(R, p2), f, tc, "attack-ish pose (front)")
    draw(ax[4], R["v"], f, tc, "rest")
    plt.tight_layout(); plt.savefig(outdir + R["key"] + "-rig.png", dpi=70); plt.close()
