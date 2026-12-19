# 사용: python3 scripts/art/relics2.py  (새 유물 4개의 24×24 그림을 src/assets/img/icon에 쓴다)
# 같은 신화권 유물 그림의 테두리를 빌려 오고, 가운데에 새 그림을 찍는다.
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from px import Pic, hexc, tri
from PIL import Image
import math

ICON = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img', 'icon')

def base(realm):
    src = Image.open(os.path.join(ICON, 'relic_mjolnir.png' if realm == 'norse' else 'relic_aegis.png')).convert('RGBA')
    im = src.copy()
    row = [src.getpixel((x, 2)) for x in range(24)]
    col = [src.getpixel((2, y)) for y in range(24)]
    for y in range(3, 21):
        for x in range(3, 21):
            a, b = row[x], col[y]
            im.putpixel((x, y), tuple((a[i] + b[i]) // 2 for i in range(3)) + (255,))
    return im

def stamp(im, pic, pal):
    g = pic.render(pal)
    im.alpha_composite(g)
    return im

def brisingamen():
    p = Pic(24, 24)
    # 목걸이 줄
    for k in range(0, 15):
        a = math.pi * (0.1 + 0.8 * k / 14)
        p.put(12 + math.cos(a) * 7, 7 + math.sin(a) * 8, 'gold')
    p.ell(12, 16, 4.2, 4.2, 'fire')
    p.ell(12, 16.5, 2.2, 2.4, 'core')
    for x, y in ((6, 11), (18, 11), (8, 14), (16, 14)):
        p.ell(x, y, 1.4, 1.4, 'gem')
    p.dot(11, 14, hexc('#ffffff'))
    return p, {'gold': tri('#9a6a1a', '#ffd25a', '#fff0a8'), 'fire': tri('#a8300c', '#ff7a20', '#ffc060'), 'core': tri('#ffb040', '#ffe08a', '#ffffff'), 'gem': tri('#8a1a10', '#e8402a', '#ff9a7a')}

def medusa():
    p = Pic(24, 24)
    # 뱀 머리카락
    for i, a in enumerate((-2.4, -1.9, -1.4, -0.9, -0.5, -2.8, -0.2)):
        x0, y0 = 12 + math.cos(a) * 5, 12 + math.sin(a) * 5
        x1, y1 = 12 + math.cos(a) * 9, 12 + math.sin(a) * 9
        p.line(x0, y0, x1, y1, 'snake:%d' % i, 2)
        p.ell(x1, y1, 1.6, 1.4, 'snake:%d' % i)
    p.ell(12, 13.5, 5.5, 6, 'face')
    p.rect(9, 12, 11, 14, 'eye:l'); p.rect(13, 12, 15, 14, 'eye:r')
    p.rect(10, 17, 14, 18, 'mouth')
    return p, {'snake': tri('#2e5a2a', '#5a9a3a', '#9ad860'), 'face': tri('#7a8a6e', '#a8b89a', '#d0dcc4'), 'eye': hexc('#d8ff60'), 'mouth': hexc('#3a2a2a')}

def draupnir():
    p = Pic(24, 24)
    for k, (cx, cy, r) in enumerate(((12, 12, 7), (8, 15, 3.5), (16, 15, 3.5))):
        p.ell(cx, cy, r, r, 'ring:%d' % k)
        p.ell(cx, cy, r - 2.2, r - 2.2, None) if False else None
    # 구멍을 비운다
    for y in range(24):
        for x in range(24):
            for cx, cy, r in ((12, 12, 4.6), (8, 15, 1.4), (16, 15, 1.4)):
                if (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= r * r: p.m[y][x] = None
    p.dot(9, 7, hexc('#ffffff')); p.dot(10, 6, hexc('#ffffff'))
    return p, {'ring': tri('#9a6a1a', '#f0b830', '#fff0a0')}

def artemis():
    p = Pic(24, 24)
    p.ell(12, 11, 7.5, 7.5, 'moon')
    for y in range(24):
        for x in range(24):
            if (x + .5 - 15.5) ** 2 + (y + .5 - 9) ** 2 <= 6.2 ** 2: p.m[y][x] = None
    # 화살
    p.line(5, 20, 19, 6, 'shaft', 1)
    p.poly([(19.5, 4.5), (20.5, 9), (15.5, 5.5)], 'tip')
    p.rect(4, 19, 7, 21, 'feather')
    return p, {'moon': tri('#8a9ac8', '#d8e4ff', '#ffffff'), 'shaft': tri('#6a4a2a', '#a8783a', '#d0a060'), 'tip': tri('#8a8aa0', '#d0d0e0', '#ffffff'), 'feather': tri('#6a8ac8', '#a8c8ff', '#e0f0ff')}

if __name__ == "__main__":
  for name, realm, fn in (('brisingamen', 'norse', brisingamen), ('medusa', 'greek', medusa), ('draupnir', 'norse', draupnir), ('artemis', 'greek', artemis)):
      pic, pal = fn()
      im = stamp(base(realm), pic, pal)
      im.save(os.path.join(ICON, 'relic_%s.png' % name))
      print('relic_%s.png' % name)
