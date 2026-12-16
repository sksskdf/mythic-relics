# 사용: python3 scripts/art/relics3.py  (힘을 늘려 주는 유물 4개의 24×24 그림을 src/assets/img/icon에 쓴다)
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from px import Pic, hexc, tri
import math
import relics2
from relics2 import base, stamp, ICON

def sleipnir():
    # 말굽 편자와 바람 줄
    p = Pic(24, 24)
    p.ell(12, 12, 7, 7.5, 'shoe')
    for y in range(24):
        for x in range(24):
            if (x + .5 - 12) ** 2 + (y + .5 - 11) ** 2 <= 3.6 ** 2 or (y > 15 and abs(x + .5 - 12) < 3): p.m[y][x] = None
    for x, y in ((7, 9), (6, 13), (17, 9), (18, 13)): p.dot(x, y, hexc('#2a2a3a'))
    for k, y in enumerate((5, 8)):
        p.line(2, y, 5, y, 'wind:%d' % k, 1)
    return p, {'shoe': tri('#5a6070', '#a8b0c0', '#eef2ff'), 'wind': tri('#5ad1ff', '#8fe4ff', '#e0faff')}

def idun():
    # 황금 사과
    p = Pic(24, 24)
    p.ell(12, 14, 7, 6.5, 'apple')
    p.line(12, 8, 13, 4, 'stem', 1)
    p.ell(16, 5.5, 3, 1.6, 'leaf')
    p.dot(9, 11, hexc('#ffffff')); p.dot(9, 12, hexc('#fff6c0'))
    return p, {'apple': tri('#9a6a1a', '#f0c030', '#fff0a0'), 'stem': tri('#4a2a14', '#7a4a24', '#a06a38'), 'leaf': tri('#2e6a2a', '#5aaa3a', '#9ae060')}

def kronos():
    # 모래시계
    p = Pic(24, 24)
    p.rect(6, 4, 18, 6, 'wood'); p.rect(6, 18, 18, 20, 'wood')
    p.poly([(7.5, 6), (16.5, 6), (12.6, 12), (11.4, 12)], 'glass')
    p.poly([(11.4, 12), (12.6, 12), (16.5, 18), (7.5, 18)], 'glass')
    p.poly([(10, 8), (14, 8), (12.3, 11), (11.7, 11)], 'sand')
    p.poly([(9.5, 17.5), (14.5, 17.5), (12, 14.5)], 'sand')
    return p, {'wood': tri('#4a2a14', '#8a5a2a', '#c08a48'), 'glass': tri('#6a8aa8', '#bfe0f0', '#ffffff'), 'sand': tri('#a87a2a', '#f0c060', '#fff0b0')}

def nike():
    # 승리의 날개
    p = Pic(24, 24)
    for k, s in enumerate((-1, 1)):
        pts = [(12, 15), (12 + s * 9, 5), (12 + s * 10, 9), (12 + s * 8, 13), (12 + s * 6, 17)]
        p.poly(pts, 'wing:%d' % k)
    p.ell(12, 15, 2, 2.5, 'gem')
    return p, {'wing': tri('#8a8aa0', '#e0e4f0', '#ffffff'), 'gem': tri('#9a6a1a', '#ffd25a', '#fff0a8')}

for name, realm, fn in (('sleipnir', 'norse', sleipnir), ('idun', 'norse', idun), ('kronos', 'greek', kronos), ('nike', 'greek', nike)):
    pic, pal = fn()
    im = stamp(base(realm), pic, pal)
    im.save(os.path.join(ICON, 'relic_%s.png' % name))
    print('relic_%s.png' % name)
