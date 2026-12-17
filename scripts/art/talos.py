# 사용: python3 scripts/art/talos.py  (src/assets/img/boss, face에 바로 쓴다)
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img')
from px import Pic, hexc, tri
from PIL import Image
import math

PAL = {
    'bronze': tri('#7a4420', '#c27a34', '#eeb25a'),
    'bronze2': tri('#5e3216', '#a0602a', '#d89848'),
    'leg': tri('#5e3216', '#9a5a26', '#c88a40'),
    'boot': tri('#3e2210', '#6e4020', '#8e5a2c'),
    'strap': tri('#4a2814', '#7a4a26', '#a06838'),
    'crest': tri('#7a1a1e', '#c8302c', '#ff6a4a'),
    'void': hexc('#1a0e0a'),
    'core': tri('#c05010', '#ff9a2a', '#ffe08a'),
    'patina': tri('#2e5a52', '#4a8a78', '#7ec4a8'),
}

def frame(i):
    p = Pic(64, 60)
    bob = [0, -1, -1, 0][i]
    sw = [0, 1, 0, -1][i]
    # 다리와 발
    p.rect(22, 45 + bob, 29, 55, 'leg:l'); p.rect(35, 45 + bob, 42, 55, 'leg:r')
    p.ell(25, 55.5, 6, 3, 'boot:l'); p.ell(39, 55.5, 6, 3, 'boot:r')
    # 치마 띠
    for k, x in enumerate(range(19, 45, 4)):
        p.rect(x, 40 + bob, x + 3, 48 + bob + (k % 2), 'strap:%d' % k)
    # 팔 (몸 뒤쪽 먼저)
    p.line(17, 31 + bob, 14 + sw, 42 + bob, 'bronze2:al', 5)
    p.line(47, 31 + bob, 50 - sw, 42 + bob, 'bronze2:ar', 5)
    # 몸통
    p.ell(32, 35 + bob, 14, 11, 'patina:body')
    # 어깨 받침
    p.ell(17, 29 + bob, 6, 5, 'bronze:pl'); p.ell(47, 29 + bob, 6, 5, 'bronze:pr')
    # 주먹
    p.ell(14 + sw, 44 + bob, 4.5, 4.5, 'bronze:fl'); p.ell(50 - sw, 44 + bob, 4.5, 4.5, 'bronze:fr')
    # 투구
    p.ell(32, 18 + bob, 13, 12, 'bronze:helm')
    p.rect(20, 18 + bob, 26, 29 + bob, 'bronze:helm'); p.rect(38, 18 + bob, 44, 29 + bob, 'bronze:helm')
    # 볏 (투구 위, 앞뒤로 살짝 흔들린다)
    cw = [0, 1, 1, 0][i]
    p.ell(32 + cw, 7 + bob, 13, 5, 'crest')
    p.rect(19, 7 + bob, 46, 12 + bob, None)  # 아래 반 지우기
    p.ell(32, 18 + bob, 13, 12, 'bronze:helm')  # 투구 다시
    p.rect(20, 18 + bob, 26, 29 + bob, 'bronze:helm'); p.rect(38, 18 + bob, 44, 29 + bob, 'bronze:helm')
    # 얼굴 틈 (T자)
    p.rect(24, 17 + bob, 41, 21 + bob, 'void')
    p.rect(30, 17 + bob, 35, 28 + bob, 'void')
    # 가슴 심장
    p.ell(32, 35 + bob, 2.6, 2.6, 'core')
    im = p.render(PAL, outline=hexc('#20120a'))
    px = im.load()
    # 볏 줄무늬
    for x in range(22, 44, 3):
        for y in range(2, 8):
            yy = y + bob
            if px[x + cw, yy][3] and px[x + cw, yy][:3] != (32, 18, 10): px[x + cw, yy] = hexc('#8a2020')
    # 눈빛
    glow = [hexc('#8ff6ff'), hexc('#c8ffff'), hexc('#8ff6ff'), hexc('#5ad0ff')][i]
    for ex in (27, 37):
        px[ex, 19 + bob] = glow; px[ex + 1, 19 + bob] = glow; px[ex, 18 + bob] = hexc('#ffffff')
    # 가슴 근육 선과 리벳
    for x in (24, 40):
        px[x, 31 + bob] = hexc('#7a4420'); px[x, 38 + bob] = hexc('#7a4420')
    for x in range(26, 39):
        if abs(x - 32) > 3: px[x, 40 + bob] = hexc('#8a5024')
    # 투구 반짝
    px[26, 9 + bob] = hexc('#fff0c0'); px[25, 10 + bob] = hexc('#fff0c0'); px[27, 10 + bob] = hexc('#ffd890')
    px[22, 32 + bob] = hexc('#fff0c0')
    return im

sheet = Image.new('RGBA', (256, 60), (0, 0, 0, 0))
frames = [frame(i) for i in range(4)]
for i, f in enumerate(frames): sheet.paste(f, (i * 64, 0), f)
sheet.save(os.path.join(OUT, 'boss', 'talos.png'))
# 얼굴: 투구 부분을 38×38에
face = Image.new('RGBA', (38, 38), (0, 0, 0, 0))
head = frames[0].crop((13, 0, 51, 38))
face.paste(head, (0, 2), head)
face.save(os.path.join(OUT, 'face', 'talos.png'))


# ===== 공격 자세: 기 모으기(두 주먹을 높이, 가슴 심장이 달아오름)·내지르기(쪼그려 앉으며 땅을 내리침) =====
def spark(px, pts, cols):
    for k, (x, y) in enumerate(pts):
        x, y = int(x), int(y)
        if 0 <= x < 64 and 0 <= y < 60: px[x, y] = cols[k % len(cols)]

def body(p, b, legs_wide=0):
    p.rect(22 - legs_wide, 45 + b, 29 - legs_wide, 55, 'leg:l'); p.rect(35 + legs_wide, 45 + b, 42 + legs_wide, 55, 'leg:r')
    p.ell(25 - legs_wide, 55.5, 6.5, 3, 'boot:l'); p.ell(39 + legs_wide, 55.5, 6.5, 3, 'boot:r')
    for k, x in enumerate(range(19, 45, 4)):
        p.rect(x, 40 + b, x + 3, 48 + b + (k % 2), 'strap:%d' % k)

def helm(p, b):
    p.ell(32, 7 + b, 13, 5, 'crest')
    p.rect(19, 7 + b, 46, 12 + b, None)
    p.ell(32, 18 + b, 13, 12, 'bronze:helm')
    p.rect(20, 18 + b, 26, 29 + b, 'bronze:helm'); p.rect(38, 18 + b, 44, 29 + b, 'bronze:helm')
    p.rect(24, 17 + b, 41, 21 + b, 'void')
    p.rect(30, 17 + b, 35, 28 + b, 'void')

def face(px, b, hot):
    for ex in (27, 37):
        px[ex, 19 + b] = hot; px[ex + 1, 19 + b] = hot; px[ex, 18 + b] = hexc('#ffffff')
    px[26, 9 + b] = hexc('#fff0c0'); px[25, 10 + b] = hexc('#fff0c0')

def pose(k):
    p = Pic(64, 60)
    if k == 0:
        b = 1
        body(p, b)
        # 두 팔을 어깨에서 위로 들어 주먹을 머리 옆 높이에
        p.line(17, 29 + b, 9, 12 + b, 'bronze2:al', 5)
        p.line(47, 29 + b, 55, 12 + b, 'bronze2:ar', 5)
        p.ell(32, 35 + b, 14, 11, 'patina:body')
        p.ell(17, 29 + b, 6, 5, 'bronze:pl'); p.ell(47, 29 + b, 6, 5, 'bronze:pr')
        p.ell(9, 9 + b, 5.5, 5.5, 'bronze:fl'); p.ell(55, 9 + b, 5.5, 5.5, 'bronze:fr')
        helm(p, b)
        p.ell(32, 35 + b, 4.5, 4.5, 'core')
        im = p.render(PAL, outline=hexc('#20120a')); px = im.load()
        face(px, b, hexc('#ffffff'))
        # 심장에서 뿜는 열기와 주먹의 불티
        spark(px, [(32, 28 + b), (25, 33 + b), (39, 33 + b), (32, 42 + b), (27, 39 + b), (37, 39 + b),
                   (3, 4), (15, 3), (2, 14), (49, 3), (61, 4), (62, 14), (9, 1), (55, 1)],
              [hexc('#ffe08a'), hexc('#ff9a2a')])
        return im
    # 내지르기: 무릎을 굽혀 낮게 앉으며 두 주먹을 앞쪽 땅에 내리꽂는다
    b = 4
    body(p, b, 2)
    p.ell(32, 35 + b, 14, 11, 'patina:body')
    helm(p, b)
    p.ell(32, 35 + b, 2.6, 2.6, 'core')
    p.line(17, 31 + b, 20, 46 + b, 'bronze2:al', 6)
    p.line(47, 31 + b, 44, 46 + b, 'bronze2:ar', 6)
    p.ell(17, 29 + b, 6, 5, 'bronze:pl'); p.ell(47, 29 + b, 6, 5, 'bronze:pr')
    p.ell(20, 51, 6, 5.5, 'bronze:fl'); p.ell(44, 51, 6, 5.5, 'bronze:fr')
    im = p.render(PAL, outline=hexc('#20120a')); px = im.load()
    face(px, b, hexc('#8ff6ff'))
    # 땅이 울리는 금과 튀는 돌
    spark(px, [(10, 56), (9, 57), (7, 58), (54, 56), (55, 57), (57, 58), (32, 58), (31, 59), (33, 59),
               (6, 48), (58, 47), (12, 43), (52, 43), (3, 53), (61, 52)],
          [hexc('#20120a'), hexc('#20120a'), hexc('#20120a'), hexc('#20120a'), hexc('#20120a'), hexc('#20120a'), hexc('#20120a'), hexc('#20120a'), hexc('#20120a'),
           hexc('#eeb25a'), hexc('#eeb25a'), hexc('#fff0c0'), hexc('#fff0c0'), hexc('#c27a34'), hexc('#c27a34')])
    return im

ps = Image.new('RGBA', (128, 60), (0, 0, 0, 0))
for k in range(2):
    f = pose(k); ps.paste(f, (k * 64, 0), f)
ps.save(os.path.join(OUT, 'boss', 'talos_pose.png'))
