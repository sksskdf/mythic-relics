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

save('troll', [troll(i) for i in range(6)], 64, 60, (13, 2, 51, 40))
save('surt', [surt(i) for i in range(4)], 64, 72, (13, 2, 51, 40))
