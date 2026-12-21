# Normalise + decimate the 9/11 STLs into web GLBs (to be meshopt-packed) and print STLs.
import trimesh, numpy as np, fast_simplification, os, sys, json
R='/Users/mes/.cache/mes-911-3d/raw/Trade Files/'
O='/Users/mes/.cache/mes-911-3d/out/'; os.makedirs(O,exist_ok=True)
SRC={
 'munson-before': R+'Munson3D prints/original munson 3d prints/Before Monochromatic.STL',
 'munson-after':  R+'Munson3D prints/original munson 3d prints/After Monochromatic.STL',
 'full-before':   R+'Munson3D prints/beforeclip.stl',
 'full-after':    R+'Munson3D prints/AfterBase.stl',
 'lidar-zoom':    R+'Updated3DModelFromLiDAR/WTCZoom.stl',
 'lidar-full':    R+'Updated3DModelFromLiDAR/FullCoverage.stl',
}
only=sys.argv[1:] or list(SRC)
info={}
for k in only:
    m=trimesh.load(SRC[k],process=False)
    m.merge_vertices(digits_vertex=5)
    v=m.vertices.astype(np.float64); f=m.faces
    b=np.array([v.min(0),v.max(0)])
    info[k]=dict(faces=int(len(f)),bounds=b.round(4).tolist())
    np.save(O+k+'_v.npy',v); np.save(O+k+'_f.npy',f)
    print(k,len(f),len(v),flush=True)
json.dump(info,open(O+'info_'+'_'.join(only)+'.json','w'),indent=1)
