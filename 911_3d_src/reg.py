# Register every model into full-before's frame (similarity in xy + z scale/offset) using building masks.
import numpy as np, sys, json, trimesh
O='/Users/mes/.cache/mes-911-3d/out/'
def pts(k,n=1500000):
    v=np.load(O+k+'_v.npy'); f=np.load(O+k+'_f.npy')
    m=trimesh.Trimesh(v,f,process=False)
    p,_=trimesh.sample.sample_surface(m,n,seed=1); return np.vstack([p,v[::max(1,len(v)//300000)]])
def ground(z):
    # most common low height = street level
    lo,hi=np.percentile(z,[1,60]); h,e=np.histogram(z[(z>=lo)&(z<=hi)],200); return e[h.argmax()]
ref='full-before'
P0=pts(ref); b0=np.array([P0.min(0),P0.max(0)]); c0=(b0[0]+b0[1])/2; ext=(b0[1]-b0[0])[:2].max()
G=384; span=ext*2.2; cell=span/G
def hmap(P,gz):
    xi=((P[:,0]-(c0[0]-span/2))/cell).astype(int); yi=((P[:,1]-(c0[1]-span/2))/cell).astype(int)
    ok=(xi>=0)&(xi<G)&(yi>=0)&(yi<G)
    H=np.full((G,G),-np.inf); np.maximum.at(H,(yi[ok],xi[ok]),P[ok,2]-gz); return H
g0=ground(P0[:,2]); H0=hmap(P0,g0)
def mask(H,thr): return ((H>thr)&np.isfinite(H)).astype(float)
thr0=0.035*ext
M0=mask(H0,thr0)
def xcorr(A,B):
    F=np.fft.rfft2(A)*np.conj(np.fft.rfft2(B)); c=np.fft.irfft2(F,s=A.shape)
    i=np.unravel_index(c.argmax(),c.shape); return c[i],i
out={ref:dict(s=1.0,th=0.0,tx=0.0,ty=0.0,gz=float(g0),zs=1.0)}
for k in sys.argv[1:]:
    P=pts(k); b=np.array([P.min(0),P.max(0)]); cm=(b[0]+b[1])/2; e=(b[1]-b[0])[:2].max()
    gz=ground(P[:,2])
    best=None
    ths=np.radians(np.arange(-40,41,1.0)) if k=='lidar-full' else np.radians(np.arange(-3,3.1,0.5))
    for s in np.exp(np.linspace(np.log(0.25),np.log(2.5),46))*ext/e:
      for th in ths:
        R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])
        Q=P.copy(); Q[:,:2]=((P[:,:2]-cm[:2])@R.T)*s+c0[:2]; Q[:,2]=(P[:,2]-gz)*s+g0
        M=mask(hmap(Q,g0),thr0)
        if M.sum()<50: continue
        v,(dy,dx)=xcorr(M0,M); sc=v/np.sqrt(M0.sum()*M.sum())
        if best is None or sc>best[0]: best=(sc,s,th,dx,dy)
    sc,s,th,dx,dy=best
    if dx>G/2: dx-=G
    if dy>G/2: dy-=G
    R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])
    # translation so that p' = R p * s + t
    t=c0[:2]-(R@cm[:2])*s+np.array([dx,dy])*cell
    out[k]=dict(s=float(s),th=float(th),tx=float(t[0]),ty=float(t[1]),gz=float(gz),zs=float(s),score=float(sc))
    print(k,out[k],flush=True)
json.dump(dict(out=out,ref=dict(g0=float(g0),c0=c0.tolist(),ext=float(ext))),open(O+'reg_'+'_'.join(sys.argv[1:])+'.json','w'),indent=1)
