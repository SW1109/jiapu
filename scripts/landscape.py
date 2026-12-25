"""Draw an original ink landscape."""
import numpy as np,cv2 as cv,random as R,math as M
from PIL import Image,ImageDraw
R.seed(97);rng=np.random.default_rng(97)
W,H=2400,1350
Y,X=np.mgrid[:H,:W].astype('f')
def noise(x,y=None):
 return cv.resize(rng.standard_normal((int(H/(y or x))+1,int(W/x)+1),dtype='f'),(W,H),interpolation=cv.INTER_CUBIC)
def clip(a):return np.clip(a,0,1)
def rough(step):
 return np.interp(np.arange(W),np.arange(0,W+step,step),rng.normal(size=len(np.arange(0,W+step,step)))).astype('f')
def pine(d,x,y,h,c):
 t=h/40
 d.line((x,y,x+t,y-h),fill=c,width=max(1,int(1.7*t)))
 for i in range(7):
  u=y-h+h*i*.11
  for j in [-1,1]:
   b=x+j*t*(i+1)*R.uniform(.7,2)
   d.line((x,u,b,u+4*t),fill=c,width=max(1,int(t)))
   for k in range(8):
    a=b+R.gauss(0,t*2.3);v=u+R.gauss(3*t,t)
    d.ellipse((a-2*t,v-t,a+2*t,v+t),fill=c)
paper=noise(125)*1.3+noise(27)*.9+noise(5)*.7+noise(1)*3
base=np.stack([247+paper,244+paper,234+paper],2)
mist=noise(310,52)*.16+noise(90,25)*.06+noise(21,9)*.03
def wash(color,alpha):
 global base
 base+=(np.array(color)-base)*clip(alpha)[:,:,None]
wash([240,191,144],.1*np.exp(-((X-440)**2+(Y-400)**2)/320**2))
wash([204,79,49],clip(72-np.hypot(X-417,Y-399))*(.83+mist*.3+noise(1)*.04))
side=clip((np.abs(X-1200)-230)/1040)
for i,(stop,amp,dark) in enumerate([(800,430,.23),(892,520,.34),(940,430,.49),(1040,310,.55),(1160,225,.7)]):
 shape=rough(220)*68+rough(92)*47+rough(37)*16+rough(10)*5+rough(3)*3+rough(1)*1
 r=stop-amp*side[0]+shape
 if i==1:r-=255*np.exp(-((X[0]-2220)/145)**2)
 if i==2:r-=182*np.exp(-((X[0]-126)/135)**2)
 if i==3:r-=142*np.exp(-((X[0]-2150)/170)**2)
 mask=Image.fromarray((255*(Y>r)).astype('uint8'));d=ImageDraw.Draw(mask)
 if i>1:
  for x in range(0,W,5):
   if R.random()<.48:pine(d,x,r[x]+6,R.uniform(8,18)*(i-1),R.randint(155,254))
 v=cv.remap(noise(27,120)*.16+noise(6,65)*.11+noise(2,8)*.085,X+noise(110)*25+noise(28)*4+Y*.24,Y,borderMode=cv.BORDER_REFLECT,interpolation=cv.INTER_LINEAR)
 fog=clip((stop-Y)/300+mist+.09)
 a=cv.GaussianBlur(np.asarray(mask)/255.,(3,3),.7)*clip((1-(Y-r)/380)+v+.05)*dark*fog*clip(side*1.6+.1)
 wash([47,80,78],a)
# dark shoreline with trees and a seven-storey pagoda
im=Image.new('L',(W,H));d=ImageDraw.Draw(im)
for right in [True,False]:
 slope=(W-X[0] if right else X[0])
 top=(1210 if right else 1260)-220*np.exp(-(slope/340)**2)+rough(63)*14+rough(15)*6+rough(3)*2
 end=600 if right else 720
 for x in range(W):
  if slope[x]>end:continue
  v=top[x]+(slope[x]/end)**4*40
  if v<1220:d.line((x,v,x,1220),fill=R.randint(170,217))
  if v<1200 and R.random()<.11:pine(d,x,v+8,R.uniform(12,115)*(1-slope[x]/end),R.randint(165,251))
 if right:
  x=2165;y=top[x]+18
  for k in range(7):
   w=39-k*3
   d.rectangle((x-w*.54,y-27,x+w*.54,y+4),fill=216)
   for q in [-1,0,1]:d.rectangle((x+q*w*.29-2,y-15,x+q*w*.29+2,y-9),fill=83)
   y-=22
   d.polygon([(x-w-7,y-7),(x-w+6,y-3),(x,y-18),(x+w-6,y-3),(x+w+7,y-7),(x+w-3,y+3),(x,y+5),(x-w+3,y+3)],fill=235)
  d.line((x,y-10,x,y-42),fill=240,width=3)
  for q in range(4):d.ellipse((x-4,y-14-q*5,x+4,y-12-q*5),fill=245)
a=np.asarray(im)/255.
wash([32,64,62],a*clip(.85+noise(8,17)*.08+mist*.3)*clip((1240-Y)/90))
wash([62,90,83],(Y>1180)*clip(noise(78,1)-1)*.105)
birds=Image.new('L',(W,H));d=ImageDraw.Draw(birds)
for x,y,l in [(516,327,20),(554,301,12),(488,290,13),(593,319,11),(566,350,8),(1950,399,17),(2020,342,10),(1993,382,11)]:
 d.polygon([(x-l,y-l*.6),(x-l*.4,y-l*.44),(x,y),(x+l*.38,y-l*.62),(x+l,y-l*.85),(x+l*.46,y-l*.4),(x,y+4),(x-l*.45,y-l*.28)],fill=173)
wash([32,51,48],np.asarray(birds)/255.)
Image.fromarray(np.clip(base+noise(1)[:,:,None]*2,0,255).astype('uint8')).save('public/ink.webp',quality=90)
