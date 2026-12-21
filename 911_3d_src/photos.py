from PIL import Image, ImageOps
import glob
D='/Users/mes/Library/CloudStorage/OneDrive-Personal/MathEasySolutions/YouTube/Video Files/MES 911Truth/3D Model/LiDAR/'
fs=sorted(glob.glob(D+'MES Model/All Angles/*.jpg'))+sorted(glob.glob(D+'MES Model/All Angles/All Angles Tripod/*.jpg'))+sorted(glob.glob(D+'MES Model/photo_*.jpg'))+[D+'IMG_7095.jpg']
O='/Users/mes/Documents/GitHub/mes.fm/911-3d/photos/'
out=[]
for i,f in enumerate(fs,1):
    im=ImageOps.exif_transpose(Image.open(f)).convert('RGB')
    a=im.copy(); a.thumbnail((1600,1600),Image.LANCZOS); a.save(O+'p%02d.jpg'%i,quality=80,optimize=True,progressive=True)
    t=im.copy(); t.thumbnail((480,480),Image.LANCZOS); t.save(O+'p%02d-t.jpg'%i,quality=74,optimize=True)
    out.append(('p%02d'%i,a.size,f.split('/')[-1]))
for o in out: print(o)
