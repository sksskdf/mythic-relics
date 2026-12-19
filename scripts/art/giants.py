# 사용: python3 scripts/art/giants.py  (트롤 왕과 수르트를 src/assets/img/boss, face에 바로 쓴다)
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img')
from px import Pic, hexc, tri
from PIL import Image

# ===== 들판의 트롤 왕: 굽은 등, 엄니, 금관, 가시 박힌 몽둥이 =====
TPAL = {
    'skin': tri('#35522a', '#5a8a3c', '#86b658'),
    'skin2': tri('#2c4622', '#4a7632', '#6e9e4a'),
    'belly': tri('#6a8448', '#98b46e', '#c4dc96'),
    'wood': tri('#45260f', '#764622', '#a66e38'),
    'knob': tri('#3e220e', '#6a3e1e', '#925a2e'),
    'gold': tri('#9a6a1a', '#e8b03a', '#ffe58a'),
    'cloth': tri('#4a1e2a', '#7a3040', '#a84858'),
    'tusk': tri('#a89a78', '#e0d6b8', '#fffbe8'),
}

def troll(i):
    p = Pic(64, 60)
    bob = [0, -1, -1, 0, 1, 1][i]
    sw = [0, -1, -2, -1, 0, 1][i]
    # 몽둥이 (몸 뒤)
    p.line(50, 44 + bob, 56 + sw, 13 + bob, 'wood', 5)
    p.ell(56 + sw, 12 + bob, 6, 7, 'knob')
    # 뒷다리와 발
    p.rect(19, 45 + bob, 28, 54, 'skin2:ll'); p.rect(37, 45 + bob, 46, 54, 'skin2:rl')
    p.ell(23, 55, 7, 3.5, 'skin2:fl'); p.ell(42, 55, 7, 3.5, 'skin2:fr')
    # 허리 천
    p.rect(18, 42 + bob, 47, 49 + bob, 'cloth')
    # 몸통 (굽은 등)
    p.ell(32, 34 + bob, 20, 14, 'skin:body')
    p.ell(32, 39 + bob, 11, 8, 'belly')
    # 왼팔은 땅까지 축 늘어지고, 오른팔은 몽둥이를 쥔다
    p.line(15, 28 + bob, 10, 46 + bob, 'skin2:al', 7)
    p.ell(10, 48 + bob, 5.5, 5, 'skin:fist')
    p.line(48, 28 + bob, 51, 40 + bob, 'skin2:ar', 7)
    p.ell(51, 43 + bob, 5, 4.5, 'skin:fist2')
    # 머리 (몸에 파묻힌 듯 낮게)
    p.ell(32, 20 + bob, 11, 9, 'skin:head')
    # 금관
    p.rect(23, 9 + bob, 42, 14 + bob, 'gold')
    for cx in (24, 29, 35, 40):
        p.poly([(cx - 2, 10 + bob), (cx + 2, 10 + bob), (cx, 5 + bob)], 'gold')
    # 엄니
    p.rect(26, 23 + bob, 28, 27 + bob, 'tusk:l'); p.rect(37, 23 + bob, 39, 27 + bob, 'tusk:r')
    im = p.render(TPAL, outline=hexc('#141a0c'))
    px = im.load()
    # 성난 붉은 눈과 눈썹, 코
    for ex in (28, 36):
        px[ex, 18 + bob] = hexc('#ff3a2a'); px[ex + 1, 18 + bob] = hexc('#ffd0a0')
        px[ex - 1, 16 + bob] = hexc('#141a0c'); px[ex, 16 + bob] = hexc('#141a0c'); px[ex + 1, 17 + bob] = hexc('#141a0c')
    px[32, 20 + bob] = hexc('#2c4622'); px[33, 20 + bob] = hexc('#2c4622')
    for x in range(29, 37): px[x, 23 + bob] = hexc('#1c2410')
    # 관의 보석
    px[32, 11 + bob] = hexc('#ff3a5a'); px[33, 11 + bob] = hexc('#ff9ab0')
    # 몽둥이 가시
    for dx, dy in ((-6, -2), (6, -3), (-4, -7), (4, -8), (0, -9), (-6, 3), (6, 3)):
        x, y = 56 + sw + dx, 12 + bob + dy
        if 0 <= x < 64 and 0 <= y < 60: px[x, y] = hexc('#d8d0c0')
    return im

# ===== 불의 거인 수르트: 흑요석 몸에 용암 금, 불꽃 머리와 수염, 뿔, 불타는 큰 칼 =====
SPAL = {
    'obs': tri('#120808', '#2c1818', '#4c2e2c'),
    'obs2': tri('#0c0606', '#221212', '#3c2422'),
    'fire': tri('#b8300c', '#ff7a1a', '#ffd44a'),
    'fire2': tri('#c84a10', '#ffa030', '#fff07a'),
    'blade': tri('#d84a10', '#ffb030', '#fff4b0'),
    'hilt': tri('#3a2410', '#6a4420', '#9a6a34'),
    'bone': tri('#7a6a50', '#c0b08a', '#efe2bc'),
    'belt': tri('#4a1e0c', '#7e3a18', '#aa5a28'),
}

def surt(i):
    p = Pic(64, 72)
    bob = [0, -1, 0, 1][i]
    fl = [0, 1, 2, 1][i]
    # 불꽃 머리칼 (머리 뒤)
    p.ell(32, 14 + bob, 12, 8 + fl * 0.5, 'fire2:hair')
    p.poly([(21, 14 + bob), (25, 2 - fl + bob), (29, 10 + bob), (32, 0 - fl + bob), (36, 10 + bob), (40, 3 - fl + bob), (44, 14 + bob)], 'fire2:hair')
    # 큰 칼 (오른손, 위로 치켜든다)
    p.line(52, 40 + bob, 59, 4 + bob, 'blade', 4)
    p.line(47, 41 + bob, 57, 39 + bob, 'hilt:guard', 2)
    # 다리
    p.rect(21, 52 + bob, 29, 66, 'obs2:ll'); p.rect(35, 52 + bob, 43, 66, 'obs2:rl')
    p.ell(24, 67, 7, 3.5, 'obs:fl'); p.ell(40, 67, 7, 3.5, 'obs:fr')
    # 허리띠와 천
    p.rect(19, 48 + bob, 45, 54 + bob, 'belt')
    # 팔
    p.line(17, 34 + bob, 13, 50 + bob, 'obs2:al', 6)
    p.ell(13, 52 + bob, 5, 4.5, 'obs:fist')
    p.line(47, 34 + bob, 52, 42 + bob, 'obs2:ar', 6)
    p.ell(52, 43 + bob, 4.5, 4.5, 'obs:fist2')
    # 몸통
    p.ell(32, 40 + bob, 15, 12, 'obs:body')
    # 어깨
    p.ell(18, 33 + bob, 6, 5, 'obs:sl'); p.ell(46, 33 + bob, 6, 5, 'obs:sr')
    # 머리와 뿔
    p.ell(32, 22 + bob, 8, 8, 'obs:head')
    p.line(26, 17 + bob, 20, 8 + bob, 'bone:hl', 3); p.line(38, 17 + bob, 44, 8 + bob, 'bone:hr', 3)
    # 불꽃 수염
    p.poly([(25, 26 + bob), (39, 26 + bob), (36, 33 + bob), (32, 37 + fl + bob), (28, 33 + bob)], 'fire:beard')
    im = p.render(SPAL, outline=hexc('#0a0404'))
    px = im.load()
    # 이글거리는 눈
    for ex in (28, 35):
        px[ex, 21 + bob] = hexc('#fff07a'); px[ex + 1, 21 + bob] = hexc('#ffb030')
    # 몸의 용암 금 (프레임마다 조금씩 밝기가 바뀐다)
    hot = [hexc('#ff6a10'), hexc('#ffa030'), hexc('#ffd44a')]
    cracks = [(26, 36), (27, 37), (28, 38), (28, 39), (36, 35), (37, 36), (37, 37), (38, 38), (31, 43), (32, 44), (33, 45), (24, 44), (40, 43), (23, 60), (24, 61), (40, 59), (39, 60), (32, 40)]
    for k, (x, y) in enumerate(cracks):
        yy = y + (bob if y < 52 else 0)
        if px[x, yy][3]: px[x, yy] = hot[(k + i) % 3]
    # 칼날 가운데 흰 줄과 불티
    for t in range(0, 30, 2):
        x = round(52 + (59 - 52) * t / 36); y = round(40 + bob + (4 - 40) * t / 36)
        if 0 <= x < 64 and 0 <= y < 72: px[x, y] = hexc('#ffffff')
    for dx, dy in ((2, -3), (-2, -8), (3, -14), (-1, -20), (2, -26)):
        x, y = 56 + dx + (fl - 1), 30 + bob + dy - fl
        if 0 <= x < 64 and 0 <= y < 72 and not px[x, y][3]: px[x, y] = hexc('#ffd44a')
    return im

def save(name, frames, fw, fh, crop):
    sheet = Image.new('RGBA', (fw * len(frames), fh), (0, 0, 0, 0))
    for i, f in enumerate(frames): sheet.paste(f, (i * fw, 0), f)
    sheet.save(os.path.join(OUT, 'boss', name + '.png'))
    face = Image.new('RGBA', (38, 38), (0, 0, 0, 0))
    head = frames[0].crop(crop)
    face.paste(head, (0, 2), head)
    face.save(os.path.join(OUT, 'face', name + '.png'))


# ===== 공격 자세 (기 모으기·내지르기): 기술을 준비할 때와 터뜨릴 때 쓰는 두 장 =====
def spark(px, w, h, pts, cols):
    for k, (x, y) in enumerate(pts):
        x, y = int(x), int(y)
        if 0 <= x < w and 0 <= y < h: px[x, y] = cols[k % len(cols)]

def troll_pose(k):
    p = Pic(64, 60)
    if k == 0:
        # 기 모으기: 몸을 뒤로 젖히고 두 팔로 몽둥이를 머리 뒤로 높이 치켜든다
        b = -2
        p.line(44, 12 + b, 15, 9 + b, 'wood', 6)
        p.ell(12, 9 + b, 8, 8, 'knob')
        p.rect(18, 46, 28, 54, 'skin2:ll'); p.rect(37, 46, 47, 54, 'skin2:rl')
        p.ell(21, 55, 8, 3.5, 'skin2:fl'); p.ell(44, 55, 8, 3.5, 'skin2:fr')
        p.rect(18, 42 + b, 47, 49 + b, 'cloth')
        p.ell(32, 34 + b, 20, 14, 'skin:body')
        p.ell(32, 38 + b, 12, 9, 'belly')
        p.line(15, 28 + b, 30, 12 + b, 'skin2:al', 7)
        p.line(48, 28 + b, 42, 12 + b, 'skin2:ar', 7)
        p.ell(32, 11 + b, 5, 4.5, 'skin:fist'); p.ell(42, 11 + b, 5, 4.5, 'skin:fist2')
        p.ell(32, 22 + b, 11, 9, 'skin:head')
        p.rect(23, 13 + b, 42, 18 + b, 'gold')
        for cx in (24, 29, 35, 40):
            p.poly([(cx - 2, 14 + b), (cx + 2, 14 + b), (cx, 10 + b)], 'gold')
        p.rect(26, 24 + b, 28, 28 + b, 'tusk:l'); p.rect(37, 24 + b, 39, 28 + b, 'tusk:r')
        p.ell(32.5, 27 + b, 4, 2.5, 'cloth:mouth')
        im = p.render(TPAL, outline=hexc('#141a0c')); px = im.load()
        for ex in (28, 36):
            px[ex, 20 + b] = hexc('#ff3a2a'); px[ex + 1, 20 + b] = hexc('#ffd0a0')
            px[ex - 1, 17 + b] = hexc('#141a0c'); px[ex, 18 + b] = hexc('#141a0c'); px[ex + 1, 18 + b] = hexc('#141a0c')
        px[32, 14 + b] = hexc('#ff3a5a')
        for x in range(30, 36): px[x, 27 + b] = hexc('#2a0a10')
        # 몽둥이 끝에 모이는 힘 (노란 점이 빙 둘러선다)
        spark(px, 64, 60, [(4, 2), (6, 16), (20, 1), (22, 16), (3, 9), (24, 8), (12, 0), (13, 18)], [hexc('#ffe58a'), hexc('#fffbe8')])
        for dx, dy in ((-6, -2), (6, -3), (-4, -7), (4, -6), (-6, 3)):
            x, y = 13 + dx, 9 + b + dy
            if 0 <= x < 64 and 0 <= y < 60: px[x, y] = hexc('#d8d0c0')
        return im
    # 내지르기: 몸을 앞으로 숙이고 몽둥이를 앞쪽 땅에 내리꽂는다
    b = 3
    p.rect(17, 46, 28, 54, 'skin2:ll'); p.rect(37, 46, 48, 54, 'skin2:rl')
    p.ell(20, 55, 8, 3.5, 'skin2:fl'); p.ell(45, 55, 8, 3.5, 'skin2:fr')
    p.rect(18, 42 + b - 2, 47, 49 + b - 2, 'cloth')
    p.ell(32, 33 + b, 21, 13, 'skin:body')
    p.ell(32, 22 + b, 11, 9, 'skin:head')
    p.rect(23, 11 + b, 42, 16 + b, 'gold')
    for cx in (24, 29, 35, 40):
        p.poly([(cx - 2, 12 + b), (cx + 2, 12 + b), (cx, 7 + b)], 'gold')
    p.rect(26, 25 + b, 28, 29 + b, 'tusk:l'); p.rect(37, 25 + b, 39, 29 + b, 'tusk:r')
    p.ell(32.5, 27 + b, 4.5, 3, 'cloth:mouth')
    # 두 팔을 오른쪽 아래로 휘둘러 몽둥이를 옆 땅에 내리친다 (몸 앞)
    p.line(14, 29 + b, 30, 42 + b, 'skin2:al', 7)
    p.line(50, 29 + b, 42, 42 + b, 'skin2:ar', 7)
    p.line(38, 44 + b, 49, 50, 'wood:f', 6)
    p.ell(53, 51, 8, 6.5, 'knob:f')
    p.ell(33, 43 + b, 5, 4.5, 'skin:fist'); p.ell(41, 44 + b, 5, 4.5, 'skin:fist2')
    im = p.render(TPAL, outline=hexc('#141a0c')); px = im.load()
    for ex in (28, 36):
        px[ex, 21 + b] = hexc('#ff3a2a'); px[ex + 1, 21 + b] = hexc('#ffd0a0')
        px[ex - 1, 19 + b] = hexc('#141a0c'); px[ex, 19 + b] = hexc('#141a0c'); px[ex + 1, 20 + b] = hexc('#141a0c')
    px[32, 13 + b] = hexc('#ff3a5a')
    for x in range(30, 36): px[x, 27 + b] = hexc('#2a0a10')
    # 땅이 갈라지고 흙이 튄다
    spark(px, 64, 60, [(46, 57), (45, 58), (43, 59), (62, 56), (63, 57), (63, 59), (54, 59), (48, 44), (62, 44), (44, 50), (60, 40), (52, 41), (40, 55)],
          [hexc('#1c2410'), hexc('#1c2410'), hexc('#1c2410'), hexc('#1c2410'), hexc('#1c2410'), hexc('#1c2410'), hexc('#1c2410'), hexc('#c8b890'), hexc('#c8b890'), hexc('#fffbe8'), hexc('#fffbe8'), hexc('#ffe58a'), hexc('#ffe58a')])
    for dx, dy in ((-8, 0), (8, -1), (-5, -5), (5, -5), (0, -6)):
        x, y = 53 + dx, 51 + dy
        if 0 <= x < 64 and 0 <= y < 60: px[x, y] = hexc('#d8d0c0')
    return im

def surt_pose(k):
    p = Pic(64, 72)
    if k == 0:
        # 기 모으기: 두 손으로 큰 칼을 머리 위로 눕혀 들고, 불꽃이 거세진다
        b = -1
        p.ell(32, 15 + b, 13, 9, 'fire2:hair')
        p.poly([(19, 15 + b), (23, 1 + b), (28, 10 + b), (32, -2 + b), (37, 10 + b), (42, 1 + b), (46, 15 + b)], 'fire2:hair')
        p.line(46, 12 + b, 6, 4 + b, 'blade', 4)
        p.line(46, 7 + b, 47, 17 + b, 'hilt:guard', 2)
        p.rect(20, 52, 29, 66, 'obs2:ll'); p.rect(35, 52, 44, 66, 'obs2:rl')
        p.ell(23, 67, 8, 3.5, 'obs:fl'); p.ell(41, 67, 8, 3.5, 'obs:fr')
        p.rect(19, 48 + b, 45, 54 + b, 'belt')
        p.ell(32, 40 + b, 15, 12, 'obs:body')
        p.line(18, 32 + b, 42, 15 + b, 'obs2:al', 6)
        p.line(46, 32 + b, 50, 15 + b, 'obs2:ar', 6)
        p.ell(18, 33 + b, 6, 5, 'obs:sl'); p.ell(46, 33 + b, 6, 5, 'obs:sr')
        p.ell(48, 13 + b, 4.5, 4.5, 'obs:fist')
        p.ell(32, 23 + b, 8, 8, 'obs:head')
        p.line(26, 18 + b, 20, 9 + b, 'bone:hl', 3); p.line(38, 18 + b, 44, 9 + b, 'bone:hr', 3)
        p.poly([(25, 27 + b), (39, 27 + b), (36, 34 + b), (32, 39 + b), (28, 34 + b)], 'fire:beard')
        im = p.render(SPAL, outline=hexc('#0a0404')); px = im.load()
        for ex in (28, 35):
            px[ex, 22 + b] = hexc('#ffffff'); px[ex + 1, 22 + b] = hexc('#ffd44a')
        hot = [hexc('#ff6a10'), hexc('#ffa030'), hexc('#ffd44a')]
        for kk, (x, y) in enumerate([(26, 36), (27, 37), (28, 38), (36, 35), (37, 36), (38, 38), (31, 43), (32, 44), (33, 45), (24, 44), (40, 43), (32, 40), (23, 60), (40, 59)]):
            yy = y + (b if y < 52 else 0)
            if px[x, yy][3]: px[x, yy] = hot[kk % 3]
        for t in range(2, 36, 2):
            x = round(46 - 40 * t / 40); y = round(12 + b - 8 * t / 40)
            if 0 <= x < 64 and 0 <= y < 72: px[x, y] = hexc('#ffffff')
        # 칼을 따라 피어오르는 불티
        spark(px, 64, 72, [(8, 0), (14, 9), (20, 0), (26, 11), (4, 8), (34, 3), (10, 12), (55, 22), (58, 30), (6, 30), (4, 40)],
              [hexc('#ffd44a'), hexc('#ff7a1a'), hexc('#fff07a')])
        return im
    # 내지르기: 칼을 왼쪽 아래로 크게 내리그어 불꽃 자국을 남긴다
    b = 2
    p.ell(32, 15 + b, 12, 8, 'fire2:hair')
    p.poly([(21, 15 + b), (25, 4 + b), (29, 11 + b), (32, 2 + b), (36, 11 + b), (40, 4 + b), (44, 15 + b)], 'fire2:hair')
    p.rect(19, 52, 28, 66, 'obs2:ll'); p.rect(36, 52, 45, 66, 'obs2:rl')
    p.ell(21, 67, 8, 3.5, 'obs:fl'); p.ell(43, 67, 8, 3.5, 'obs:fr')
    p.rect(19, 48 + b, 45, 54 + b, 'belt')
    p.ell(32, 40 + b, 15, 12, 'obs:body')
    p.ell(18, 33 + b, 6, 5, 'obs:sl'); p.ell(46, 33 + b, 6, 5, 'obs:sr')
    p.ell(32, 23 + b, 8, 8, 'obs:head')
    p.line(26, 18 + b, 20, 9 + b, 'bone:hl', 3); p.line(38, 18 + b, 44, 9 + b, 'bone:hr', 3)
    p.poly([(25, 27 + b), (39, 27 + b), (36, 34 + b), (32, 38 + b), (28, 34 + b)], 'fire:beard')
    # 두 팔이 왼쪽 아래로, 칼은 몸 앞을 가로지른다
    p.line(46, 34 + b, 28, 46 + b, 'obs2:ar', 6)
    p.line(18, 34 + b, 22, 46 + b, 'obs2:al', 6)
    p.line(22, 49 + b, 3, 69, 'blade:f', 4)
    p.line(17, 44 + b, 28, 52 + b, 'hilt:guard', 2)
    p.ell(25, 47 + b, 5, 4.5, 'obs:fist')
    im = p.render(SPAL, outline=hexc('#0a0404')); px = im.load()
    for ex in (28, 35):
        px[ex, 22 + b] = hexc('#ffffff'); px[ex + 1, 22 + b] = hexc('#ffd44a')
    hot = [hexc('#ff6a10'), hexc('#ffa030'), hexc('#ffd44a')]
    for kk, (x, y) in enumerate([(26, 36), (27, 37), (36, 35), (37, 36), (38, 38), (33, 45), (24, 44), (40, 43), (32, 40), (23, 60), (40, 59)]):
        yy = y + (b if y < 52 else 0)
        if px[x, yy][3]: px[x, yy] = hot[kk % 3]
    for t in range(2, 22, 2):
        x = round(22 - 19 * t / 24); y = round(49 + b + (69 - 49 - b) * t / 24)
        if 0 <= x < 64 and 0 <= y < 72: px[x, y] = hexc('#ffffff')
    # 오른쪽 위에서 왼쪽 아래로 내리그은 불꽃 자국 (빈 곳에만)
    import math as _m
    for t in range(0, 60):
        a = -0.9 + t / 60 * 3.4
        for r, col in ((28, hexc('#fff07a')), (30, hexc('#ffd44a')), (32, hexc('#ff7a1a')), (34, hexc('#b8300c'))):
            x = round(32 + _m.cos(a) * r); y = round(42 + _m.sin(a) * r * 0.9)
            if 0 <= x < 64 and 0 <= y < 72 and not px[x, y][3] and (t + r) % 3: px[x, y] = col
    return im

def save_pose(name, frames, fw, fh):
    sheet = Image.new('RGBA', (fw * len(frames), fh), (0, 0, 0, 0))
    for i, f in enumerate(frames): sheet.paste(f, (i * fw, 0), f)
    sheet.save(os.path.join(OUT, 'boss', name + '_pose.png'))

save('troll', [troll(i) for i in range(6)], 64, 60, (13, 2, 51, 40))
save('surt', [surt(i) for i in range(4)], 64, 72, (13, 2, 51, 40))
save_pose('troll', [troll_pose(k) for k in range(2)], 64, 60)
save_pose('surt', [surt_pose(k) for k in range(2)], 64, 72)
