"""Draw a dusk landscape with gilded ridgelines for the dark theme."""
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageDraw

w, h = 2400, 1350
rng = np.random.default_rng(873)
y, x = np.mgrid[:h, :w].astype('f')
sky = np.zeros((h,w,3),'f')
sky[:] = [16,30,32]

def noise(a,b):
    return cv2.resize(rng.standard_normal((b,a),dtype='f'),(w,h),interpolation=cv2.INTER_CUBIC)

def blend(rgb,mask):
    sky[:] += (np.asarray(rgb,'f')-sky)*np.clip(mask,0,1)[:,:,None]

blend([44,78,76],y/h*.85 + noise(5,6)*.035)
d = np.hypot(x-2020,y-305)
blend([214,154,85],.29*np.exp(-d**2/330**2)+.16*np.exp(-d**2/110**2))
blend([249,212,154],(62-d)*.89)
blend([70,80,71],np.maximum(noise(7,55)-.2,0)*.14*np.exp(-((y-350)/110)**2))
blend([209,149,91],np.exp(-((y-835)/300)**2)*.48)
for i in range(6):
    rough=sum(noise(k,1)[0]*scale for k,scale in [(13,53),(34,21),(83,12),(213,6),(510,2)])
    ridge=755+i*79-abs((x[0]-1200)/1200)**1.6*(320-i*20)+rough
    if i==2: ridge-=110*np.exp(-((x[0]-240)/135)**2)
    dist=y-ridge
    trees=noise(540,30)*2.3
    mist=noise(8,31)*.055+noise(28,87)*.02
    blend([24-i*2,58-i*5,58-i*5], (dist+trees)*np.clip(.83-dist/385+mist,.26,1).clip(0,1) / 12)
    blend([124,144,122],np.clip(dist/223+mist,0,.30)*(dist>0))
    blend([217,173,108],(1.4-np.abs(dist))*(.19 if i%2==0 else .38))
    if i==4: cliff=ridge
# Water and a broken reflection
water=y>1130
blend([16,35,37],water)
blend([103,143,133],water*(.24+noise(27,490)*.065)*np.exp(-(y-1130)/180))
blend([230,172,103],water*np.exp(-((x-2020+noise(1,120)*27)/104)**2)*np.maximum(noise(15,490),0)*.55)
sky += rng.normal(0,1.5,(h,w,1))
im=Image.fromarray(np.clip(sky,0,255).astype('uint8'))
draw=ImageDraw.Draw(im)
for i in range(110):
    px,py=rng.integers([0,0],[w,480])
    r=rng.choice([.5,1.,1.5])
    if np.hypot(px-2020,py-305)<65: continue
    draw.ellipse((px-r,py-r,px+r,py+r),fill=(144,149,126))
# Pavilion, warm windows and dark eaves
a,b=187,cliff[187]+22
for j in range(540):
    top=b-6+max(0,abs(j-a)-48)*.99+6*np.sin(j*.05)+rng.normal(0,1.6)
    if top>=1130: continue
    draw.line((j,top,j,1130),fill=(18,31,31))
    if abs(j-a)>56 and rng.random()<.11:
        length=rng.uniform(9,63)
        for level in range(5):
            z=top-length+level*length*.18
            t=(level+1)*length*.053
            draw.polygon([(j,z),(j-t,z+length*.37),(j+t,z+length*.37)],fill=(18,31,31))
for k in range(3):
    span=61-k*8
    draw.rectangle((a-span*.61,b-42,a+span*.61,b),fill=(18,31,31))
    for j in range(-2,3):
        t=a+j*span*.22
        draw.rectangle((t-3,b-33,t+3,b-17),fill=(219,162,92))
    b-=39
    edge=[(a-span-9,b-12),(a-span+11,b-5),(a,b-25),(a+span-11,b-5),(a+span+9,b-12)]
    draw.polygon(edge+[(a+span-3,b+4),(a,b+7),(a-span+3,b+4)],fill=(18,31,31))
    draw.line(edge,fill=(169,134,87),width=2)
draw.line((a,b-25,a,b-51),fill=(33,42,32),width=3)
im.save(Path(__file__).resolve().parents[1]/'public'/'dusk.webp',quality=92)
