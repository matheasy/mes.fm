import numpy as np, json, sys, glob, trimesh
from PIL import Image
O='/Users/mes/.cache/mes-911-3d/out/'
exec(open('/Users/mes/.cache/mes-911-3d/scripts/reglib.py').read())
reg={}
for f in glob.glob(O+'reg_*.json'): reg.update(json.load(open(f))['out'])
P0=pts('full-before'); b0=np.array([P0.min(0),P0.max(0)]); c0=(b0[0]+b0[1])/2; ext=(b0[1]-b0[0])[:2].max()
G=768; span=ext*2.2; cell=span/G; g0=reg['full-before']['gz']
def hmap(P):
    xi=((P[:,0]-(c0[0]-span/2))/cell).astype(int); yi=((P[:,1]-(c0[1]-span/2))/cell).astype(int)
    ok=(xi>=0)&(xi<G)&(yi>=0)&(yi<G); H=np.full((G,G),-np.inf); np.maximum.at(H,(yi[ok],xi[ok]),P[ok,2]-g0); return H
thr=0.035*ext
M0=(hmap(P0)>thr).astype(float)
def xf(P,r):
    R=np.array([[np.cos(r['th']),-np.sin(r['th'])],[np.sin(r['th']),np.cos(r['th'])]])
    Q=P.copy(); Q[:,:2]=(P[:,:2]@R.T)*r['s']+[r['tx'],r['ty']]; Q[:,2]=(P[:,2]-r['gz'])*r['s']+g0; return Q
def score(M):
    F=np.fft.rfft2(M0)*np.conj(np.fft.rfft2(M)); c=np.fft.irfft2(F,s=M0.shape); i=np.unravel_index(c.argmax(),c.shape)
    return c[i]/np.sqrt(M0.sum()*M.sum()), i
for k in sys.argv[1:]:
    P=pts(k); r0=dict(reg[k]); best=None
    # pivot at model centre so scale/rot don't shift it
    for ds in np.linspace(0.94,1.06,25):
      for dth in np.radians(np.linspace(-1.5,1.5,13)):
        r=dict(r0); 
        cm=np.array([(P[:,0].min()+P[:,0].max())/2,(P[:,1].min()+P[:,1].max())/2])
        R0=np.array([[np.cos(r0['th']),-np.sin(r0['th'])],[np.sin(r0['th']),np.cos(r0['th'])]])
        cw=R0@cm*r0['s']+[r0['tx'],r0['ty']]
        r['s']=r0['s']*ds; r['th']=r0['th']+dth
        R=np.array([[np.cos(r['th']),-np.sin(r['th'])],[np.sin(r['th']),np.cos(r['th'])]])
        t=cw-R@cm*r['s']; r['tx'],r['ty']=t
        M=(hmap(xf(P,r))>thr).astype(float); sc,(dy,dx)=score(M)
        if dx>G/2: dx-=G
        if dy>G/2: dy-=G
        if best is None or sc>best[0]: best=(sc,dict(r,tx=r['tx']+dx*cell,ty=r['ty']+dy*cell))
    sc,r=best; r['score']=float(sc); r['zs']=r['s']; reg[k]=r; print(k,r,flush=True)
    M=(hmap(xf(P,r))>thr)
    img=np.zeros((G,G,3),np.uint8); img[...,0]=M0*255; img[...,1]=M*255
    Image.fromarray(img[::-1]).save('/private/tmp/claude-501/s/066363321908/scratchpad/ov_'+k+'.png')
    json.dump({kk:reg[kk] for kk in reg},open(O+'final_'+k+'.json','w'),indent=1)
