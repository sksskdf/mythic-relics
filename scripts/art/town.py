# 사용: python3 scripts/art/town.py
# 모닥불 마을의 시설 그림: 대장간, 신들의 전당, 보관함, 모루를 src/assets/img/town에 쓴다.
# 밑변 가운데가 서 있는 자리다 (scene.ts가 발밑에 맞춰 그린다).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from px import Pic, hexc, tri

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'img', 'town')
os.makedirs(OUT, exist_ok=True)

STONE = tri('#3a3448', '#6e6680', '#a49cb6')
BRICK = tri('#4a1e16', '#8a3a26', '#c0644a')
ROOF = tri('#3a1a12', '#7a3420', '#b45a34')
WOOD = tri('#3a2210', '#7a4a22', '#b07a40')
DARK = tri('#140a10', '#24141c', '#3a2430')
FIRE = tri('#c0400c', '#ff8a20', '#ffe080')
GOLD = tri('#7a4a10', '#e0a838', '#fff0a0')
IRON = tri('#2a2a36', '#5a5e70', '#9aa0b4')
MARBLE = tri('#8a84a0', '#d8d4e6', '#ffffff')
PILLAR = tri('#9a94b0', '#e6e2f0', '#ffffff')
INNER = tri('#1c1430', '#2e2450', '#42386a')
VIOLET = tri('#3a1a5a', '#6a3aa0', '#9a6ad0')
GLOW = tri('#c08a30', '#ffd88a', '#fff6d0')
PLANK = tri('#4a2c14', '#8a5a2c', '#c08a4a')
TEAL = tri('#163a3a', '#2a6a64', '#4aa090')
CRATE = tri('#5a3a16', '#a06a30', '#d8a060')


def forge():
    p = Pic(60, 54)
    p.rect(9, 25, 51, 52, 'stone')
    p.poly([(7, 29), (30, 12), (53, 29)], 'gable')
    p.rect(40, 3, 48, 22, 'brick')
    p.rect(39, 2, 49, 5, 'cap')
    p.poly([(2, 28), (30, 8), (58, 28), (54, 30), (30, 13), (6, 30)], 'roof')
    p.rect(12, 38, 28, 52, 'mouth')
    p.ell(20, 39, 8, 6, 'mouth')
    p.ell(20, 46, 5.5, 4.5, 'fire')
    p.rect(33, 35, 46, 52, 'door')
    p.rect(46, 31, 56, 38, 'sign')
    # 돌벽 줄눈과 지붕 널, 굴뚝 불티
    for y in range(28, 52, 4):
        for x in range(10 + (y // 4) % 2 * 3, 51, 6):
            if not (12 <= x <= 28 and y >= 34) and not (33 <= x <= 46 and y >= 35):
                p.dot(x, y, hexc('#3a3448'))
    for x in range(14, 47, 4):
        for y in range(20, 29):
            if abs(x - 30) < (y - 12) * 1.35: p.dot(x, y, hexc('#4a2c14'))
    for i in range(4):
        p.dot(36, 39 + i * 3, hexc('#3a2210'))
        p.dot(43, 39 + i * 3, hexc('#3a2210'))
    p.dot(44, 44, hexc('#ffd25a'))
    p.dot(50, 34, hexc('#ffd25a')); p.dot(51, 34, hexc('#ffd25a')); p.dot(52, 34, hexc('#ffd25a')); p.dot(51, 33, hexc('#ffd25a'))
    for x, y in ((43, 1), (45, 0)):
        p.dot(x, y, hexc('#ffb040'))
    return 'forge', p, {'gable': PLANK, 'stone': STONE, 'brick': BRICK, 'cap': STONE, 'roof': ROOF, 'mouth': DARK, 'fire': FIRE, 'door': WOOD, 'sign': WOOD}


def hall():
    p = Pic(68, 60)
    p.rect(13, 21, 55, 46, 'inner')
    p.rect(29, 28, 39, 46, 'glow')
    for x in (16, 25, 43, 52):
        p.rect(x - 2, 21, x + 3, 46, 'pillar')
    p.rect(9, 17, 59, 22, 'beam')
    p.poly([(6, 18), (34, 3), (62, 18)], 'roof')
    p.ell(34, 12, 3.2, 3.2, 'gold')
    p.rect(10, 45, 58, 49, 'step')
    p.rect(6, 49, 62, 53, 'step2')
    p.rect(2, 53, 66, 58, 'step3')
    for x in (19, 47):
        p.rect(x, 24, x + 3, 37, 'banner')
    # 기둥 홈, 깃발 금실, 지붕 금테
    for x in (16, 25, 43, 52):
        for y in range(23, 45, 2):
            p.dot(x, y, hexc('#b0aac4'))
    for x in (19, 47):
        p.dot(x + 1, 30, hexc('#ffd25a')); p.dot(x + 1, 31, hexc('#ffd25a'))
    for x in range(10, 59, 3):
        p.dot(x, 19, hexc('#ffd25a'))
    return 'hall', p, {'inner': INNER, 'glow': GLOW, 'pillar': PILLAR, 'beam': MARBLE, 'roof': MARBLE, 'gold': GOLD, 'step': MARBLE, 'step2': STONE, 'step3': STONE, 'banner': VIOLET}


def storage():
    p = Pic(62, 48)
    p.rect(10, 19, 50, 46, 'plank')
    p.poly([(9, 22), (30, 10), (51, 22)], 'gable')
    p.ell(30, 17, 2.5, 2.5, 'win')
    p.poly([(5, 21), (30, 6), (55, 21), (51, 23), (30, 11), (9, 23)], 'roof')
    p.rect(21, 28, 39, 46, 'door')
    p.ell(6, 38, 5, 8, 'barrel')
    p.rect(46, 34, 59, 46, 'crate')
    p.rect(49, 26, 58, 34, 'crate2')
    for x in range(13, 50, 4):
        for y in range(20, 46, 3):
            if not (21 <= x <= 39 and y >= 28): p.dot(x, y, hexc('#4a2c14'))
    p.line(22, 29, 38, 45, 'band')
    p.line(38, 29, 22, 45, 'band')
    p.dot(30, 37, hexc('#ffd25a')); p.dot(30, 38, hexc('#ffd25a'))
    for y in (34, 41):
        for x in range(2, 11): p.dot(x, y, hexc('#2a2a36'))
    for y in range(35, 46): p.dot(52, y, hexc('#5a3a16'))
    return 'storage', p, {'gable': WOOD, 'win': GLOW, 'plank': PLANK, 'roof': TEAL, 'door': WOOD, 'barrel': WOOD, 'crate': CRATE, 'crate2': CRATE, 'band': IRON}


def anvil():
    p = Pic(20, 14)
    p.poly([(1, 2), (15, 2), (19, 4), (15, 6), (4, 6)], 'top')
    p.rect(7, 6, 13, 10, 'waist')
    p.rect(4, 10, 16, 13, 'foot')
    p.rect(0, 9, 3, 13, 'log')
    return 'anvil', p, {'top': IRON, 'waist': IRON, 'foot': IRON, 'log': WOOD}


for f in (forge, hall, storage, anvil):
    name, pic, pal = f()
    pic.render(pal).save(os.path.join(OUT, name + '.png'))
    print('wrote', name)
