# 사용: python3 scripts/art/deep.py  (6~10번째 지역 수호자를 src/assets/img/boss, face에 바로 쓴다)
# 앞 다섯 수호자의 색만 바꾸지 않고, 저마다 다른 몸매로 새로 그린다.
import sys, os, math; sys.path.insert(0, os.path.dirname(__file__))
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img')
from px import Pic, hexc, tri
from PIL import Image


def put(px, w, h, x, y, c):
    if 0 <= x < w and 0 <= y < h: px[x, y] = c


# ===== 6. 밤숲의 트롤 족장: 이끼 덮인 굽은 몸, 사슴뿔 같은 가지 관, 빛나는 버섯 등롱 지팡이 =====
NPAL = {
    'skin': tri('#1e3a3a', '#2f5e58', '#4a8a7a'),
    'skin2': tri('#18302e', '#264c48', '#3c7266'),
    'moss': tri('#2a4a18', '#4a7a26', '#76a83a'),
    'bark': tri('#2a1a10', '#4a3020', '#6e4a30'),
    'cap': tri('#5a1e5a', '#9a3a9a', '#d070d0'),
    'lamp': tri('#9ac020', '#d8ff6a', '#f8ffd0'),
    'cloth': tri('#22183a', '#3a2c5a', '#5a4a84'),
    'bone': tri('#8a8270', '#c8c0a4', '#f0ead0'),
}

def elder(i):
    p = Pic(64, 64)
    bob = [0, -1, 0, 1][i]
    gl = [0, 1, 2, 1][i]
    # 지팡이와 등롱 (몸 뒤)
    p.line(9, 60, 12, 14 + bob, 'bark:staff', 3)
    p.line(12, 14 + bob, 6, 9 + bob, 'bark:hook', 2)
    p.ell(7, 16 + bob, 4.5, 5.5, 'lamp')
    # 다리
    p.rect(22, 48 + bob, 29, 59, 'skin2:ll'); p.rect(36, 48 + bob, 43, 59, 'skin2:rl')
    p.ell(25, 60, 6.5, 3, 'skin2:fl'); p.ell(40, 60, 6.5, 3, 'skin2:fr')
    # 누더기 천
    p.poly([(19, 42 + bob), (46, 42 + bob), (48, 54 + bob), (43, 51 + bob), (38, 55 + bob), (33, 51 + bob), (27, 55 + bob), (22, 51 + bob), (17, 54 + bob)], 'cloth')
    # 몸통
    p.ell(33, 36 + bob, 17, 13, 'skin:body')
    # 등의 이끼와 버섯
    p.ell(38, 26 + bob, 13, 7, 'moss:back')
    p.ell(46, 22 + bob, 4.5, 3, 'cap:m1'); p.rect(45, 23 + bob, 47, 27 + bob, 'bone:s1')
    p.ell(39, 20 + bob, 3.5, 2.5, 'cap:m2'); p.rect(38, 21 + bob, 40, 24 + bob, 'bone:s2')
    # 팔: 왼팔은 지팡이를 쥐고, 오른팔은 길게 늘어진다
    p.line(19, 31 + bob, 13, 38 + bob, 'skin2:al', 6)
    p.ell(12, 38 + bob, 4.5, 4, 'skin:fl2')
    p.line(48, 32 + bob, 52, 48 + bob, 'skin2:ar', 6)
    p.ell(52, 50 + bob, 5, 4.5, 'skin:fr2')
    # 머리
    p.ell(27, 22 + bob, 10, 9, 'skin:head')
    # 가지 관 (사슴뿔처럼)
    p.line(21, 15 + bob, 15, 4 + bob, 'bark:al', 2); p.line(17, 8 + bob, 11, 7 + bob, 'bark:al2', 2); p.line(18, 10 + bob, 20, 3 + bob, 'bark:al3', 2)
    p.line(32, 14 + bob, 37, 3 + bob, 'bark:ar', 2); p.line(35, 7 + bob, 41, 6 + bob, 'bark:ar2', 2); p.line(34, 9 + bob, 31, 2 + bob, 'bark:ar3', 2)
    # 수염 같은 이끼
    p.poly([(21, 26 + bob), (33, 26 + bob), (30, 33 + bob), (27, 36 + bob), (24, 33 + bob)], 'moss:beard')
    im = p.render(NPAL, outline=hexc('#0a1414'))
    px = im.load()
    # 빛나는 노란 눈
    for ex in (23, 29):
        put(px, 64, 64, ex, 21 + bob, hexc('#f8ffd0')); put(px, 64, 64, ex + 1, 21 + bob, hexc('#d8ff6a'))
    # 엄니
    put(px, 64, 64, 23, 26 + bob, hexc('#f0ead0')); put(px, 64, 64, 31, 26 + bob, hexc('#f0ead0'))
    # 등롱 빛 점 (깜박인다)
    for dx, dy in ((-3, -5), (3, -6), (-5, 1), (4, 3), (0, -8)):
        if (dx + gl) % 3: put(px, 64, 64, 7 + dx, 16 + bob + dy - gl, hexc('#e8ff8a'))
    # 버섯 점
    put(px, 64, 64, 45, 21 + bob, hexc('#ffd0ff')); put(px, 64, 64, 39, 19 + bob, hexc('#ffd0ff'))
    return im


# ===== 7. 안개 거인 베르겔미르: 두건을 쓴 큰 몸, 아래는 안개로 흩어지고, 얼음 발톱의 긴 팔 =====
FPAL = {
    'robe': tri('#3a3258', '#5a5284', '#8478b0'),
    'robe2': tri('#2c2646', '#463e6a', '#665c90'),
    'hood': tri('#2a2442', '#4a4270', '#6e64a0'),
    'void': hexc('#0c0a18'),
    'ice': tri('#4a8ab0', '#8ad0f0', '#e0faff'),
    'beard': tri('#8a9ab8', '#c4d2ea', '#f4faff'),
    'mist': tri('#6a6a90', '#9a9cc0', '#cfd2ec'),
}

def fog(i):
    p = Pic(72, 64)
    bob = [0, -1, -2, -1][i]
    wv = [0, 1, 0, -1][i]
    # 안개 자락 (아래가 흩어진다)
    for k, x in enumerate(range(18, 56, 6)):
        h = 54 + ((k + i) % 3) * 2
        p.poly([(x, 44 + bob), (x + 7, 44 + bob), (x + 4 + wv, h), (x + 2 + wv, h + 2)], 'mist:%d' % k)
    # 긴 팔 (몸 뒤로 늘어진다)
    p.line(20, 26 + bob, 9 + wv, 44 + bob, 'robe2:al', 7)
    p.line(52, 26 + bob, 63 - wv, 44 + bob, 'robe2:ar', 7)
    # 얼음 발톱
    for dx in (-3, 0, 3):
        p.line(9 + wv + dx, 46 + bob, 8 + wv + dx * 1.4, 53 + bob, 'ice:cl%d' % dx, 2)
        p.line(63 - wv + dx, 46 + bob, 64 - wv + dx * 1.4, 53 + bob, 'ice:cr%d' % dx, 2)
    # 몸 (넓은 옷)
    p.poly([(22, 20 + bob), (50, 20 + bob), (56, 48 + bob), (16, 48 + bob)], 'robe:body')
    # 두건
    p.ell(36, 17 + bob, 13, 12, 'hood')
    p.poly([(26, 10 + bob), (36, -2 + bob), (46, 10 + bob)], 'hood')
    p.ell(36, 19 + bob, 8, 7, 'void')
    # 얼음 수염
    p.poly([(29, 23 + bob), (43, 23 + bob), (41, 33 + bob), (36, 40 + bob), (31, 33 + bob)], 'beard')
    # 가슴의 얼음 결정
    p.poly([(36, 28 + bob), (39, 33 + bob), (36, 38 + bob), (33, 33 + bob)], 'ice:gem')
    im = p.render(FPAL, outline=hexc('#0c0a18'))
    px = im.load()
    # 두건 속 차가운 눈
    for ex in (32, 39):
        put(px, 72, 64, ex, 18 + bob, hexc('#e0faff')); put(px, 72, 64, ex + 1, 18 + bob, hexc('#8ad0f0'))
    # 안개 알갱이
    for k, (x, y) in enumerate(((14, 50), (24, 58), (40, 60), (54, 57), (60, 50), (30, 62))):
        if (k + i) % 2: put(px, 72, 64, x + wv, y, hexc('#cfd2ec'))
    return im


# ===== 8. 파도의 거인 트리톤: 물고기 꼬리, 산호 관, 삼지창, 소라 =====
TRPAL = {
    'scale': tri('#0e4a5a', '#1a7a8a', '#3ab0b0'),
    'scale2': tri('#0a3a48', '#146272', '#2a9098'),
    'skin': tri('#3a7a8a', '#6ab0b8', '#a4e0dc'),
    'fin': tri('#1a5a8a', '#2e8ac8', '#7ad0ff'),
    'coral': tri('#a02a3a', '#e85a5a', '#ffa08a'),
    'gold': tri('#8a6a1a', '#d8b03a', '#ffe88a'),
    'shell': tri('#a07a5a', '#e8c8a0', '#fff4e0'),
    'hair': tri('#0a2e3a', '#16505a', '#2a7a80'),
}

def triton(i):
    p = Pic(64, 64)
    bob = [0, -1, -1, 0][i]
    sw = [0, 1, 2, 1][i]
    # 삼지창 (몸 뒤)
    p.line(54, 62, 56, 8 + bob, 'gold:pole', 3)
    for dx in (-5, 0, 5):
        p.line(56 + dx, 12 + bob, 56 + dx, 3 + bob - (2 if dx == 0 else 0), 'gold:t%d' % dx, 2)
    p.rect(50, 11 + bob, 63, 14 + bob, 'gold:bar')
    # 꼬리 (아래에서 감긴다)
    p.ell(30, 54, 18, 7, 'scale2:coil')
    p.poly([(8, 50 + sw), (2, 44 + sw), (4, 58 + sw)], 'fin:tail')
    p.ell(32, 47 + bob, 12, 8, 'scale:hip')
    # 등지느러미
    p.poly([(18, 30 + bob), (12, 24 + bob), (14, 38 + bob)], 'fin:back')
    # 팔
    p.line(19, 30 + bob, 14, 43 + bob, 'skin:al', 6)
    p.ell(14, 45 + bob, 4.5, 4, 'skin:fl')
    p.line(45, 30 + bob, 54, 36 + bob, 'skin:ar', 6)
    p.ell(55, 36 + bob, 4.5, 4, 'skin:fr')
    # 몸통
    p.ell(32, 34 + bob, 14, 11, 'skin:body')
    p.rect(22, 39 + bob, 43, 42 + bob, 'gold:belt')
    # 소라 (허리에)
    p.poly([(20, 40 + bob), (27, 38 + bob), (26, 45 + bob)], 'shell')
    # 머리와 머리칼
    p.ell(32, 18 + bob, 11, 8, 'hair:back')
    p.ell(32, 19 + bob, 8, 8, 'skin:head')
    p.poly([(22, 18 + bob), (25, 30 + bob), (28, 20 + bob)], 'hair:l')
    p.poly([(42, 18 + bob), (39, 30 + bob), (36, 20 + bob)], 'hair:r')
    # 산호 관
    for cx, h in ((25, 6), (29, 9), (33, 10), (37, 8), (41, 5)):
        p.line(cx, 13 + bob, cx + (1 if cx > 33 else -1), 13 - h + bob, 'coral:c%d' % cx, 2)
    p.rect(24, 11 + bob, 41, 14 + bob, 'coral:band')
    im = p.render(TRPAL, outline=hexc('#061820'))
    px = im.load()
    # 바다빛 눈
    for ex in (28, 35):
        put(px, 64, 64, ex, 19 + bob, hexc('#e0ffff')); put(px, 64, 64, ex + 1, 19 + bob, hexc('#3af0f0'))
    for x in range(30, 35): put(px, 64, 64, x, 23 + bob, hexc('#205060'))
    # 비늘 점
    for k, (x, y) in enumerate(((26, 46), (32, 48), (38, 46), (20, 54), (30, 56), (40, 55))):
        put(px, 64, 64, x, y + (bob if y < 50 else 0), hexc('#7af0e0'))
    # 물방울
    for k, (x, y) in enumerate(((10, 30), (50, 22), (6, 40))):
        if (k + i) % 2: put(px, 64, 64, x, y - sw, hexc('#c0f8ff'))
    return im


# ===== 9. 밤의 여신 닉스: 별 박힌 망토를 날개처럼 펼치고 떠 있는 하얀 가면, 초승달 =====
XPAL = {
    'cloak': tri('#120a24', '#24163e', '#3a2a5e'),
    'cloak2': tri('#0c0618', '#1a102e', '#2c204a'),
    'lining': tri('#3a0a2a', '#6a1a48', '#9a2e6a'),
    'mask': tri('#9a94b0', '#e4e0f0', '#ffffff'),
    'moon': tri('#b08a2a', '#f0d060', '#fff8c0'),
    'hair': tri('#0a0614', '#160c28', '#241640'),
}

def nyx(i):
    p = Pic(80, 60)
    bob = [0, -1, -2, -1][i]
    wg = [0, 1, 2, 1][i]
    # 초승달 (머리 뒤)
    p.ell(40, 12 + bob, 11, 11, 'moon')
    p.ell(45, 9 + bob, 9.5, 9.5, None)
    # 망토 날개
    p.poly([(36, 18 + bob), (6, 10 + bob - wg), (2, 30 + bob - wg), (10, 44 + bob), (22, 40 + bob), (30, 50 + bob), (40, 46 + bob)], 'cloak2:wl')
    p.poly([(44, 18 + bob), (74, 10 + bob - wg), (78, 30 + bob - wg), (70, 44 + bob), (58, 40 + bob), (50, 50 + bob), (40, 46 + bob)], 'cloak2:wr')
    # 안감 (붉은 보라)
    p.poly([(36, 22 + bob), (12, 16 + bob - wg), (10, 30 + bob - wg), (24, 34 + bob)], 'lining:l')
    p.poly([(44, 22 + bob), (68, 16 + bob - wg), (70, 30 + bob - wg), (56, 34 + bob)], 'lining:r')
    # 몸 (아래로 갈수록 가늘게 흩어진다)
    p.poly([(31, 20 + bob), (49, 20 + bob), (46, 46 + bob), (40, 56 + bob), (34, 46 + bob)], 'cloak:body')
    # 머리칼과 가면
    p.ell(40, 17 + bob, 9, 9, 'hair')
    p.ell(40, 19 + bob, 6, 7, 'mask')
    im = p.render(XPAL, outline=hexc('#06030c'))
    px = im.load()
    # 가면의 눈 구멍과 눈물 무늬
    for ex in (37, 42):
        put(px, 80, 60, ex, 18 + bob, hexc('#ff3a8a')); put(px, 80, 60, ex, 19 + bob, hexc('#1a0a20'))
        put(px, 80, 60, ex, 21 + bob, hexc('#9a2e6a')); put(px, 80, 60, ex, 22 + bob, hexc('#9a2e6a'))
    # 망토의 별 (반짝인다)
    stars = ((10, 22), (16, 30), (8, 34), (22, 26), (28, 40), (20, 38), (70, 22), (64, 30), (72, 34), (58, 26), (52, 40), (60, 38), (38, 34), (42, 40), (40, 28))
    for k, (x, y) in enumerate(stars):
        if px[x, y + bob][3] and (k + i) % 3:
            put(px, 80, 60, x, y + bob, hexc('#fff8c0') if k % 2 else hexc('#c8b0ff'))
    return im


# ===== 10. 세계뱀 요르문간드: 굵게 똬리를 틀고 고개를 든 뱀, 뿔, 독니, 금빛 배 =====
JPAL = {
    'scale': tri('#1a3a1e', '#2e6230', '#4a8e44'),
    'scale2': tri('#142e18', '#244e26', '#3a7236'),
    'belly': tri('#8a6a1a', '#d8aa3a', '#ffe08a'),
    'horn': tri('#5a4a3a', '#9a8a6a', '#d8ccaa'),
    'fang': tri('#b8b0a0', '#ece6d8', '#ffffff'),
    'mouth': tri('#4a0a0a', '#8a1a1a', '#c03a2a'),
    'fin': tri('#6a1a1a', '#b03a2a', '#e86a4a'),
}

def serpent(i):
    p = Pic(80, 64)
    bob = [0, -1, -2, -1][i]
    sw = [0, 1, 0, -1][i]
    # 꼬리 끝
    p.poly([(70, 52), (79, 44 - sw), (74, 56)], 'scale2:tail')
    # 아래 똬리 두 겹
    p.ell(40, 54, 30, 9, 'scale2:c1')
    p.ell(38, 47, 22, 7, 'scale:c2')
    p.ell(38, 49, 16, 3, 'belly:b2')
    # 세운 목
    p.poly([(30, 46), (46, 46), (48 + sw, 28 + bob), (44 + sw, 18 + bob), (36 + sw, 18 + bob), (32 + sw, 28 + bob)], 'scale:neck')
    p.poly([(35, 46), (41, 46), (42 + sw, 28 + bob), (38 + sw, 22 + bob), (36 + sw, 28 + bob)], 'belly:nb')
    # 등지느러미
    for k, y in enumerate(range(22, 44, 5)):
        p.poly([(47 + sw * (1 - k / 5), y + bob * (1 - k / 5)), (53 + sw, y - 3 + bob), (48 + sw * (1 - k / 5), y + 4 + bob * (1 - k / 5))], 'fin:%d' % k)
    # 머리
    p.ell(40 + sw, 15 + bob, 12, 8, 'scale:head')
    # 벌린 입
    p.poly([(31 + sw, 18 + bob), (49 + sw, 18 + bob), (46 + sw, 25 + bob), (34 + sw, 25 + bob)], 'mouth')
    # 뿔
    p.line(32 + sw, 10 + bob, 25 + sw, 2 + bob, 'horn:l', 3)
    p.line(48 + sw, 10 + bob, 55 + sw, 2 + bob, 'horn:r', 3)
    im = p.render(JPAL, outline=hexc('#081008'))
    px = im.load()
    # 독니
    for x in (34, 45):
        put(px, 80, 64, x + sw, 19 + bob, hexc('#ffffff')); put(px, 80, 64, x + sw, 20 + bob, hexc('#ece6d8')); put(px, 80, 64, x + sw, 21 + bob, hexc('#ece6d8'))
    # 붉은 눈
    for ex in (34, 45):
        put(px, 80, 64, ex + sw, 13 + bob, hexc('#ffe08a')); put(px, 80, 64, ex + 1 + sw, 13 + bob, hexc('#ff3a1a'))
    # 혀
    put(px, 80, 64, 40 + sw, 24 + bob, hexc('#ff5a7a')); put(px, 80, 64, 40 + sw, 26 + bob, hexc('#ff5a7a'))
    # 비늘 무늬 (똬리)
    for k, (x, y) in enumerate(((18, 52), (28, 56), (50, 56), (60, 52), (26, 46), (50, 46), (14, 56), (66, 56))):
        put(px, 80, 64, x, y, hexc('#7ac060'))
    return im


def save(name, frames, fw, fh, crop):
    sheet = Image.new('RGBA', (fw * len(frames), fh), (0, 0, 0, 0))
    for i, f in enumerate(frames): sheet.paste(f, (i * fw, 0), f)
    sheet.save(os.path.join(OUT, 'boss', name + '.png'))
    face = Image.new('RGBA', (38, 38), (0, 0, 0, 0))
    head = frames[0].crop(crop)
    face.paste(head, (0, 2), head)
    face.save(os.path.join(OUT, 'face', name + '.png'))

save('elder', [elder(i) for i in range(4)], 64, 64, (8, 2, 46, 40))
save('fog', [fog(i) for i in range(4)], 72, 64, (17, 0, 55, 38))
save('triton', [triton(i) for i in range(4)], 64, 64, (13, 0, 51, 38))
save('nyx', [nyx(i) for i in range(4)], 80, 60, (21, 2, 59, 40))
save('serpent', [serpent(i) for i in range(4)], 80, 64, (21, 0, 59, 38))
