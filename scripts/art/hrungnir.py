# 사용: python3 scripts/art/hrungnir.py  (요툰헤임 눈길의 수호자 '바위 거인 흐룽니르'를 boss/frost, face/frost에 쓴다)
# 이야기 속 흐룽니르처럼 머리와 심장이 돌이고(심장은 세 뿔 모양), 숫돌 몽둥이와 돌 방패를 든다. 어깨와 머리에는 눈이 쌓였다.
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img')
from px import Pic, hexc, tri
from PIL import Image

PAL = {
    'rock': tri('#3e4656', '#68748a', '#98a6bc'),
    'rock2': tri('#323846', '#525c70', '#7a869c'),
    'dark': tri('#262a34', '#3c4250', '#566072'),
    'snow': tri('#9ab4d0', '#d8e8f8', '#ffffff'),
    'hone': tri('#5a4a3a', '#8a7658', '#b8a27a'),
    'shield': tri('#4a3a2c', '#6e5a44', '#94805e'),
    'rim': tri('#5a6476', '#8a96aa', '#c0cadc'),
    'heart': tri('#1e6aa0', '#4ab0ff', '#c8f0ff'),
    'moss': tri('#2a4a3a', '#3e6a52', '#5a9070'),
}
OL = hexc('#12141c')

def put(px, x, y, c):
    if 0 <= x < 64 and 0 <= y < 60: px[x, y] = c

def legs(p, b, wide=0):
    p.rect(19 - wide, 44 + b, 29 - wide, 55, 'rock2:ll'); p.rect(35 + wide, 44 + b, 45 + wide, 55, 'rock2:rl')
    p.ell(23 - wide, 55.5, 7.5, 3.5, 'dark:fl'); p.ell(41 + wide, 55.5, 7.5, 3.5, 'dark:fr')

def torso(p, b):
    # 각진 바위 몸통과 어깨, 가슴 가운데 세 뿔 심장
    p.poly([(16, 26 + b), (48, 26 + b), (51, 38 + b), (46, 48 + b), (18, 48 + b), (13, 38 + b)], 'rock:body')
    p.poly([(24, 40 + b), (40, 40 + b), (38, 47 + b), (26, 47 + b)], 'rock2:belly')
    p.ell(15, 27 + b, 8, 6, 'rock:sl'); p.ell(49, 27 + b, 8, 6, 'rock:sr')
    p.ell(14, 23 + b, 6, 2.5, 'snow:sl'); p.ell(50, 23 + b, 6, 2.5, 'snow:sr')
    p.poly([(32, 30 + b), (37, 33 + b), (35, 38 + b), (32, 36 + b), (29, 38 + b), (27, 33 + b)], 'heart')

def head(p, b):
    # 작은 돌머리가 어깨 사이에 묻혀 있다
    p.poly([(25, 11 + b), (39, 11 + b), (42, 18 + b), (40, 26 + b), (24, 26 + b), (22, 18 + b)], 'rock:head')
    p.ell(32, 11 + b, 8, 3, 'snow:cap')
    p.rect(26, 22 + b, 38, 25 + b, 'dark:jaw')

def face(px, b, hot=False):
    for ex in (28, 35):
        put(px, ex, 18 + b, hexc('#ffffff') if hot else hexc('#c8f0ff')); put(px, ex + 1, 18 + b, hexc('#4ab0ff'))
        put(px, ex - 1, 16 + b, OL); put(px, ex, 16 + b, OL); put(px, ex + 1, 16 + b, OL)
    for x in range(27, 38, 2): put(px, x, 22 + b, hexc('#c0cadc'))

def cracks(px, b, i=0):
    hot = [hexc('#4ab0ff'), hexc('#c8f0ff'), hexc('#8ad0ff')]
    for k, (x, y) in enumerate([(20, 31), (21, 32), (21, 33), (44, 33), (43, 34), (43, 35), (24, 44), (40, 44), (22, 48), (42, 48)]):
        yy = y + (b if y < 44 else 0)
        if px[x, yy][3]: px[x, yy] = hot[(k + i) % 3]
    put(px, 32, 33 + b, hexc('#ffffff'))

def frame(i):
    p = Pic(64, 60)
    b = [0, -1, -1, 0][i]
    sw = [0, 1, 0, -1][i]
    # 숫돌 몽둥이 (오른손, 몸 뒤로 세워 든다)
    p.line(50, 44 + b, 54 + sw, 14 + b, 'dark:grip', 4)
    p.poly([(48 + sw, 4 + b), (58 + sw, 2 + b), (63 + sw, 9 + b), (60 + sw, 17 + b), (50 + sw, 17 + b), (46 + sw, 10 + b)], 'hone:top')
    legs(p, b)
    torso(p, b)
    # 왼팔에 둥근 돌 방패, 오른팔은 몽둥이를 쥔다
    p.line(13, 29 + b, 11, 40 + b, 'rock2:al', 7)
    p.line(51, 29 + b, 51, 40 + b, 'rock2:ar', 7)
    p.ell(51, 43 + b, 5, 4.5, 'rock:fr')
    p.ell(11, 41 + b, 9, 10, 'rim:shield')
    p.ell(11, 41 + b, 7, 8, 'shield')
    p.ell(11, 41 + b, 2.5, 2.5, 'rim:boss')
    head(p, b)
    im = p.render(PAL, outline=OL); px = im.load()
    face(px, b)
    cracks(px, b, i)
    # 방패의 금과 눈 알갱이
    put(px, 8, 37 + b, hexc('#3c3024')); put(px, 9, 38 + b, hexc('#3c3024')); put(px, 14, 45 + b, hexc('#3c3024'))
    for k, (x, y) in enumerate(((6, 8), (60, 20), (4, 22), (58, 30))):
        if (k + i) % 2: put(px, x, y - sw, hexc('#ffffff'))
    return im

def pose(k):
    p = Pic(64, 60)
    if k == 0:
        # 기 모으기: 숫돌을 두 손으로 머리 위로 치켜들어 던질 채비, 심장이 밝게 타오른다
        b = 1
        legs(p, b, 1)
        p.line(15, 28 + b, 22, 10 + b, 'rock2:al', 7)
        p.line(49, 28 + b, 42, 10 + b, 'rock2:ar', 7)
        torso(p, b)
        head(p, b)
        p.poly([(18, 3), (30, 0), (44, 1), (50, 6), (44, 11), (22, 11), (14, 7)], 'hone:held')
        p.ell(22, 9 + b, 5, 4.5, 'rock:fl'); p.ell(42, 9 + b, 5, 4.5, 'rock:fr')
        p.ell(11, 40 + b, 8, 9, 'rim:shield'); p.ell(11, 40 + b, 6, 7, 'shield')
        im = p.render(PAL, outline=OL); px = im.load()
        face(px, b, True)
        cracks(px, b, 1)
        for x, y in ((32, 28), (25, 32), (39, 32), (32, 40), (8, 0), (56, 0), (5, 6), (59, 6), (10, 12), (54, 12)):
            if not px[x, y][3] or y > 26: put(px, x, y, hexc('#c8f0ff'))
        return im
    # 내지르기: 몸을 앞으로 숙이며 숫돌을 앞쪽 땅에 내리치고, 방패로 몸을 가린다
    b = 4
    legs(p, b, 3)
    torso(p, b)
    head(p, b)
    p.line(15, 29 + b, 20, 40 + b, 'rock2:al', 7)
    p.line(49, 29 + b, 42, 44 + b, 'rock2:ar', 7)
    p.poly([(34, 47), (46, 43), (58, 45), (62, 51), (56, 57), (38, 57), (32, 52)], 'hone:down')
    p.ell(42, 46 + b - 2, 5, 4.5, 'rock:fr')
    p.ell(17, 42 + b, 8, 9, 'rim:shield'); p.ell(17, 42 + b, 6, 7, 'shield'); p.ell(17, 42 + b, 2.5, 2.5, 'rim:boss')
    im = p.render(PAL, outline=OL); px = im.load()
    face(px, b, True)
    cracks(px, b, 2)
    # 갈라지는 얼음 바닥과 튀는 눈덩이
    for x, y in ((28, 57), (27, 58), (25, 59), (60, 57), (61, 58), (63, 59), (44, 57), (44, 58), (45, 59)):
        put(px, x, y, OL)
    for x, y in ((26, 44), (62, 44), (24, 50), (63, 50), (36, 41), (54, 40), (20, 56)):
        if not px[x, y][3]: put(px, x, y, hexc('#ffffff'))
    return im

frames = [frame(i) for i in range(4)]
sheet = Image.new('RGBA', (256, 60), (0, 0, 0, 0))
for i, f in enumerate(frames): sheet.paste(f, (i * 64, 0), f)
sheet.save(os.path.join(OUT, 'boss', 'frost.png'))
ps = Image.new('RGBA', (128, 60), (0, 0, 0, 0))
for k in range(2):
    f = pose(k); ps.paste(f, (k * 64, 0), f)
ps.save(os.path.join(OUT, 'boss', 'frost_pose.png'))
face_im = Image.new('RGBA', (38, 38), (0, 0, 0, 0))
hd = frames[0].crop((13, 2, 51, 40))
face_im.paste(hd, (0, 2), hd)
face_im.save(os.path.join(OUT, 'face', 'frost.png'))
