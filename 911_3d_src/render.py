import numpy as np, fast_simplification, sys
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
O='/Users/mes/.cache/mes-911-3d/out/'
ks=sys.argv[1].split(','); out=sys.argv[2]
fig=plt.figure(figsize=(6*len(ks),6))
for i,k in enumerate(ks):
    v=np.load(O+k+'_v.npy'); f=np.load(O+k+'_f.npy')
    if len(f)>40000: v,f=fast_simplification.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=1-40000/len(f))
    tri=v[f]; n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]); n/=np.linalg.norm(n,axis=1)[:,None]+1e-12
    L=np.array([0.4,-0.5,0.77]); sh=np.clip(np.abs(n@L),0.15,1)
    ax=fig.add_subplot(1,len(ks),i+1,projection='3d')
    ax.add_collection3d(Poly3DCollection(tri,facecolors=plt.cm.gray(sh*0.85+0.1),linewidths=0))
    mn,mx=v.min(0),v.max(0); c=(mn+mx)/2; r=(mx-mn).max()/2
    ax.set_xlim(c[0]-r,c[0]+r);ax.set_ylim(c[1]-r,c[1]+r);ax.set_zlim(mn[2],mn[2]+2*r)
    ax.view_init(35,-60); ax.set_axis_off(); ax.set_title(k)
plt.tight_layout(); plt.savefig(out,dpi=70)
