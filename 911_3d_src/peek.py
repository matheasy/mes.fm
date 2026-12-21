import trimesh,glob,numpy as np
from PIL import Image
out='/private/tmp/claude-501/s/066363321908/scratchpad/'
for f in sorted(glob.glob('/Users/mes/.cache/mes-911-3d/raw/Trade Files/**/*.[sS][tT][lL]',recursive=True)):
    m=trimesh.load(f,process=False)
    # sample points on surface for heightmap
    pts,_=trimesh.sample.sample_surface(m, 2000000) if len(m.faces)>0 else (m.vertices,None)
    b=m.bounds; ext=b[1]-b[0]
    W=500; H=int(W*ext[1]/ext[0])
    xi=((pts[:,0]-b[0,0])/ext[0]*(W-1)).astype(int); yi=((b[1,1]-pts[:,1])/ext[1]*(H-1)).astype(int)
    img=np.zeros((H,W)); np.maximum.at(img,(yi,xi),(pts[:,2]-b[0,2])/ext[2])
    name=f.split('/')[-1].replace(' ','_')
    Image.fromarray((img*255).astype(np.uint8)).save(out+'peek_'+name+'.png')
    print(name,W,H)
