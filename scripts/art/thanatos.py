# 사용: python3 scripts/art/thanatos.py  (src/assets/img/boss, face에 바로 쓴다)
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img')
from px import Pic, hexc, tri
from PIL import Image
import math

PAL = {
    'wing': tri('#262a40', '#474e70', '#7880aa'),
    'wing2': tri('#1c1f30', '#363c5a', '#5a6288'),
    'robe': tri('#2a1840', '#4a2c6e', '#7a50a8'),
    'hood': tri('#22143a', '#3e2462', '#6a4496'),
    'bone': tri('#a89a8a', '#e8e0d0', '#ffffff'),
    'void': hexc('#120a18'),
    'wood': tri('#3a2414', '#6a4426', '#8e6238'),
    'blade': tri('#6a7890', '#b8c8dc', '#f0f8ff'),
    'trim': tri('#7a5a1a', '#c8a03a', '#ffe08a'),
}

def frame(i):
    p = Pic(64, 60)
    bob = [0, -1, -2, -1][i]
    flap = [0, 1, 2, 1][i]
    # 날개 (뒤): 깃털 끝이 아래로 늘어진다
    for side in (-1, 1):
        ox = 32
        tip = (ox + side * 30, 12 - flap + bob)
        pts = [(ox + side * 4, 26 + bob), tip, (ox + side * 31, 18 - flap + bob), (ox + side * 27, 30 + bob), (ox + side * 22, 36 + bob), (ox + side * 16, 40 + bob), (ox + side * 8, 38 + bob)]
        p.poly(pts, 'wing:%d' % side)
        # 깃털 줄
        for k in range(4):
            fx = ox + side * (10 + k * 5)
            p.poly([(fx, 26 + bob), (fx + side * 6, 24 - flap // 2 + bob - k), (fx + side * 4, 38 + bob - k * 2), (fx + side * 1, 36 + bob - k)], 'wing2:%d%d' % (side, k))
    # 낫 자루 (몸 뒤)
    p.line(49, 6 + bob, 45, 56 + bob, 'wood', 2)
    # 옷자락: 아래 끝이 흔들린다
    w = [0, 1, 0, -1][i]
    pts = [(21, 25 + bob), (43, 25 + bob), (47, 46 + bob), (44 + w, 53 + bob), (40, 50 + bob), (36 - w, 55 + bob), (32, 51 + bob), (28 + w, 55 + bob), (24, 50 + bob), (20 - w, 53 + bob), (17, 46 + bob)]
    p.poly(pts, 'robe')
    # 허리띠
    p.rect(21, 37 + bob, 44, 39 + bob, 'trim')
    # 두건
    p.ell(32, 19 + bob, 12.5, 12, 'hood')
    p.poly([(20, 22 + bob), (32, 2 + bob), (44, 22 + bob)], 'hood')
    # 얼굴: 해골
    p.ell(32, 21 + bob, 7.5, 7, 'bone')
    p.rect(28, 25 + bob, 37, 29 + bob, 'bone:jaw')
    # 손 (뼈) 과 소매
    p.ell(46, 33 + bob, 4, 3.5, 'robe:sleeve')
    p.ell(46, 34 + bob, 2.5, 2.5, 'bone:hand')
    p.ell(18, 33 + bob, 4, 3.5, 'robe:sleeve2')
    p.ell(18, 34 + bob, 2.5, 2.5, 'bone:hand2')
    # 낫 날 (앞)
    blade = [(49, 5 + bob), (44, 2 + bob), (36, 1 + bob), (28, 3 + bob), (23, 7 + bob), (30, 5 + bob), (38, 5 + bob), (45, 7 + bob), (49, 9 + bob)]
    p.poly(blade, 'blade')
    im = p.render(PAL, outline=hexc('#0e0814'))
    px = im.load()
    # 눈구멍과 붉은 빛
    eye = [hexc('#ff4a5a'), hexc('#ff8a8a'), hexc('#ff4a5a'), hexc('#d02a3a')][i]
    for ex in (28, 34):
        for dx in range(3):
            for dy in range(3): px[ex + dx, 19 + bob + dy] = hexc('#120a18')
        px[ex + 1, 20 + bob] = eye; px[ex + 1, 19 + bob] = hexc('#ffd0d0')
    px[32, 23 + bob] = hexc('#3a2a34'); px[31, 24 + bob] = hexc('#3a2a34'); px[33, 24 + bob] = hexc('#3a2a34')
    for x in range(29, 36, 2): px[x, 27 + bob] = hexc('#5a4a50')
    # 낫 날 반짝
    px[33, 2 + bob] = hexc('#ffffff'); px[34, 2 + bob] = hexc('#ffffff')
    # 두건 끝 별
    return im

sheet = Image.new('RGBA', (256, 60), (0, 0, 0, 0))
frames = [frame(i) for i in range(4)]
for i, f in enumerate(frames): sheet.paste(f, (i * 64, 0), f)
sheet.save(os.path.join(OUT, 'boss', 'thanatos.png'))
face = Image.new('RGBA', (38, 38), (0, 0, 0, 0))
head = frames[0].crop((13, 0, 51, 38))
face.paste(head, (0, 1), head)
face.save(os.path.join(OUT, 'face', 'thanatos.png'))
