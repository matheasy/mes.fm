def pts(k,n=1500000):
    v=np.load(O+k+'_v.npy'); f=np.load(O+k+'_f.npy')
    m=trimesh.Trimesh(v,f,process=False)
    p,_=trimesh.sample.sample_surface(m,n,seed=1); return np.vstack([p,v[::max(1,len(v)//300000)]])
def ground(z):
    lo,hi=np.percentile(z,[1,60]); h,e=np.histogram(z[(z>=lo)&(z<=hi)],200); return e[h.argmax()]
