# Build web GLBs (metres, glTF y-up) + print 3MF/STL (mm) for mes.fm/911-3d from the registered models.
import numpy as np, json, glob, trimesh, fast_simplification, zipfile, io, os, sys, subprocess
O='/Users/mes/.cache/mes-911-3d/out/'; W=O+'web/'; PR=O+'print/'; os.makedirs(W,exist_ok=True); os.makedirs(PR,exist_ok=True)
reg=json.load(open(O+'final_lidar-zoom.json'))
if os.path.exists(O+'final_lidar-full.json'): reg['lidar-full']=json.load(open(O+'final_lidar-full.json'))['lidar-full']
K=63.4/2.58                     # metres per unit of full-before (tower width 63.4 m)
C0=np.array([2.0497,-0.3644])   # midpoint of the two towers in full-before units
G0=reg['full-before']['gz']
MODELS={ # id: (source, web triangles, print triangles)
 'munson-before':(40000,40000),'munson-after':(125000,125000),'full-before':(21000,21000),
 'full-after':(350000,700000),'lidar-zoom':(450000,900000),'lidar-full':(600000,1000000)}
PRINT_MM=200.0
# pairs share one print scale (metres across the bigger model of the pair -> 200 mm)
GROUP={'munson-before':736.4,'munson-after':736.4,'full-before':None,'full-after':None,'lidar-zoom':None,'lidar-full':None}
FULL_W=None
info={}
def to_m(k,v):
    r=reg[k]; R=np.array([[np.cos(r['th']),-np.sin(r['th'])],[np.sin(r['th']),np.cos(r['th'])]])
    q=np.empty_like(v); q[:,:2]=(v[:,:2]@R.T)*r['s']+[r['tx'],r['ty']]; q[:,2]=(v[:,2]-r['gz'])*r['s']+G0
    q[:,:2]-=C0; q[:,2]-=G0; return q*K
def dec(v,f,n):
    if len(f)<=n*1.02: return v,f
    v2,f2=fast_simplification.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=1-n/len(f)); return v2.astype(np.float64),f2
def w3mf(path,v,f,name):
    vs='\n'.join('<vertex x="%.3f" y="%.3f" z="%.3f"/>'%tuple(p) for p in v)
    ts='\n'.join('<triangle v1="%d" v2="%d" v3="%d"/>'%tuple(t) for t in f)
    model=('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
      '<metadata name="Title">%s</metadata><metadata name="Designer">see mes.fm/911-3d</metadata><resources><object id="1" type="model" name="%s"><mesh><vertices>\n%s\n</vertices><triangles>\n%s\n</triangles></mesh></object></resources>'
      '<build><item objectid="1"/></build></model>')%(name,name,vs,ts)
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        z.writestr('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr('3D/3dmodel.model',model)
only=sys.argv[1:] or list(MODELS)
_fa=to_m('full-after',np.load(O+'full-after_v.npy')); FULLW=float(max(_fa.max(0)[:2]-_fa.min(0)[:2])); del _fa
for k in only:
    nw,np_=MODELS[k]
    v=np.load(O+k+'_v.npy'); f=np.load(O+k+'_f.npy'); vm=to_m(k,v)
    # web
    a,b=dec(vm,f,nw)
    m=trimesh.Trimesh(a@np.array([[1,0,0],[0,0,-1],[0,1,0]]),b,process=False)   # z-up -> y-up: (x,y,z)->(x,z,-y)
    raw=W+k+'.raw.glb'; m.export(raw)
    subprocess.run(['/private/tmp/claude-501/s/066363321908/scratchpad/gp/node_modules/.bin/gltfpack','-i',raw,'-o',W+k+'.glb','-cc','-noq' if False else '-vp','14'],check=True,capture_output=True)
    os.remove(raw)
    # print (mm, longest side PRINT_MM, sitting on z=0)
    p,q=dec(vm,f,np_); mn=p.min(0); ext=p.max(0)-mn; span=GROUP.get(k) or max(ext[:2])
    if k=='full-before': span=FULLW
    sc=PRINT_MM/span
    pm=(p-[mn[0]+ext[0]/2,mn[1]+ext[1]/2,mn[2]])*sc
    tm=trimesh.Trimesh(pm,q,process=False)
    w3mf(PR+'wtc-'+k+'.3mf',pm,q,'WTC '+k)
    if len(q)<=130000: tm.export(PR+'wtc-'+k+'.stl')
    info[k]=dict(web_tris=int(len(b)),print_tris=int(len(q)),bbox_m=np.round([vm.min(0),vm.max(0)],1).tolist(),
        print_mm=np.round(ext*sc,1).tolist(),scale=int(round(1000/sc)),watertight=bool(tm.is_watertight),
        web_kb=os.path.getsize(W+k+'.glb')//1024,print_kb=os.path.getsize(PR+'wtc-'+k+'.3mf')//1024)
    print(k,info[k],flush=True)
    json.dump(info,open(O+'build_'+k+'.json','w'))
