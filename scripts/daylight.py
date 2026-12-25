"""Render a morning sky for the light constellation theme, offline."""
import cv2
import numpy as np
from PIL import Image
from pathlib import Path

w, h = 2400, 1350
rng = np.random.default_rng(441)
y, x = np.mgrid[:h, :w].astype('f')
x /= w
y /= h

def noise(nx, ny):
    return cv2.resize(rng.standard_normal((ny, nx), dtype='f'),
                      (w, h), interpolation=cv2.INTER_CUBIC)

def blend(rgb, amount):
    sky[:] += (np.array(rgb, 'f') - sky) * np.clip(amount, 0, 1)[:, :, None]

def mist(cx, cy, sx, sy):
    return np.exp(-((x-cx)/sx)**2 - ((y-cy)/sy)**2)

sky = np.zeros((h, w, 3), 'f')
sky[:] = [162, 205, 255]
blend([229, 239, 255], y*1.55)
blend([255, 251, 239], mist(.48, .39, .34, .45)*.74)
blend([254, 212, 172], mist(.03, .69, .36, .3)*.94)
blend([255, 225, 196], mist(.99, .74, .3, .3)*.78)
blend([245, 251, 255], mist(.05, .02, .28, .18)*.89)
blend([216, 210, 255], mist(.97, .05, .31, .41)*.52)
blend([255,255,255], (noise(6,15)*.08+noise(11,90)*.02+.12)*(.9-y))
# Warp several banks of clouds independently. Each bank has a sunlit rim.
for i in range(4):
    edge = np.abs(x-.52)*2
    top = .78+i*.116 - edge**2*(.5+.05*i)
    warp = noise(8, 6)*.02+noise(23, 20)*.007
    cloud = noise(9, 7)*.06+noise(18, 13)*.03+noise(43, 32)*.013
    cloud += noise(107, 73)*.006+noise(300, 200)*.002+noise(900, 620)*.001
    dist = y-top+cloud
    light = np.exp(-np.maximum(dist, 0)*16)
    blend([255, 247, 227], np.exp(-np.abs(dist)*35)*.32)
    blend([255, 254, 249], np.clip(dist*150, 0, 1)*(.54+.37*light))
    blend([153, 195, 246], np.clip((dist-.008)*12, 0, .72)*(.4+warp*5+noise(23, 18)*.1))
blend([255, 250, 235], mist(.03, .53, .25, .2)*.58)
blend([251, 253, 255], np.clip(y*1.6-1.04, 0, 1))
sky += rng.normal(0, 1.2, (h,w,1))
Image.fromarray(np.clip(sky,0,255).astype('uint8')).save(
    Path(__file__).resolve().parents[1]/'public'/'sky.webp', quality=94)
