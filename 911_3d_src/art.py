from PIL import Image, ImageOps, ImageDraw
D='/Users/mes/Library/CloudStorage/OneDrive-Personal/MathEasySolutions/YouTube/Video Files/MES 911Truth/3D Model/LiDAR/MES Model/'
O='/Users/mes/Documents/GitHub/mes.fm/mes.fm/911-3d/img/'
a=ImageOps.exif_transpose(Image.open(D+'All Angles/20241115_100015.jpg')).convert('RGB'); print(a.size)
a.save('/private/tmp/claude-501/s/066363321908/scratchpad/a0.jpg')
b=ImageOps.exif_transpose(Image.open(D+'photo_2024-11-14_12-18-17.jpg')).convert('RGB'); print(b.size)
b.save('/private/tmp/claude-501/s/066363321908/scratchpad/b0.jpg')
lg=a.crop((504,0,3528,3024)).resize((512,512),Image.LANCZOS)
m=Image.new('L',(512,512),0); ImageDraw.Draw(m).rounded_rectangle((0,0,511,511),radius=72,fill=255)
o=Image.new('RGBA',(512,512),(0,0,0,0)); o.paste(lg,(0,0),m); o.save(O+'logo.png',optimize=True)
o.resize((352,352),Image.LANCZOS).save('/Users/mes/Documents/GitHub/mes.fm/mes.fm/img/911-3d-logo.png',optimize=True)
sh=b.crop((0,170,1280,842)).resize((1200,630),Image.LANCZOS); sh.save(O+'logo-big.png',optimize=True); sh.save(O+'share.jpg',quality=84)
t=b.crop((0,60,1280,913)).resize((900,600),Image.LANCZOS); t.save('/Users/mes/Documents/GitHub/mes.fm/mes.fm/img/911-3d-icon.jpg',quality=84)
