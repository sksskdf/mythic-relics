# 사용: python3 scripts/art/relics4.py  (깊은 지역 유물 4개의 24×24 그림을 src/assets/img/icon에 쓴다)
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from px import Pic, hexc, tri
from relics2 import base, stamp, ICON

def huginn():
    # 마주 보는 까마귀 두 마리
    p = Pic(24, 24)
    for k, s in enumerate((-1, 1)):
        cx = 12 + s * 4.6
        p.ell(cx, 13, 3.6, 4.4, 'crow:%d' % k)
        p.ell(cx - s * 0.5, 8.5, 2.6, 2.4, 'crow:%d' % k)
        p.poly([(cx + s * 1.5, 11), (cx + s * 5, 7), (cx + s * 3.8, 14)], 'wingb:%d' % k)
        p.poly([(cx - s * 2.5, 8), (cx - s * 5.2, 9), (cx - s * 2.5, 9.6)], 'beak')
        p.rect(cx - 1, 17, cx + 1, 20, 'crow:%d' % k)
        p.dot(cx - s * 1.2, 8, hexc('#ffe060'))
    return p, {'crow': tri('#141428', '#34344e', '#6a6a90'), 'wingb': tri('#1c1c34', '#44446a', '#8080b0'), 'beak': tri('#8a6a1a', '#e0b040', '#fff0a0')}

def hephaestus():
    # 모루와 불타는 쇳덩이, 망치
    p = Pic(24, 24)
    p.poly([(3, 12), (19, 12), (21, 14), (15, 15), (15, 18), (18, 20), (6, 20), (9, 18), (9, 15), (5, 14)], 'iron')
    p.ell(12, 10.5, 3.5, 1.6, 'hot')
    p.line(15, 3, 20, 8, 'haft', 2)
    p.poly([(12, 2), (16, 0.5), (18.5, 4), (14.5, 6)], 'head')
    for x, y in ((7, 8), (17, 9), (10, 6)): p.dot(x, y, hexc('#ffd060'))
    return p, {'iron': tri('#2a2a34', '#5a5e6e', '#9aa0b0'), 'hot': tri('#c03a10', '#ff8a2a', '#fff0a0'), 'haft': tri('#4a2a14', '#8a5a2a', '#c08a48'), 'head': tri('#3a3a46', '#7a7e90', '#c8ccd8')}

def loki():
    # 반쪽은 웃고 반쪽은 찡그린 초록 가면, 뿔
    p = Pic(24, 24)
    p.poly([(3, 2), (8, 7), (5, 10)], 'horn')
    p.poly([(21, 2), (16, 7), (19, 10)], 'horn')
    p.ell(12, 13, 7.5, 8, 'mask')
    for x in range(12, 24):
        for y in range(24):
            if p.m[y][x] == 'mask': p.m[y][x] = 'mask2'
    p.order['mask2'] = len(p.order)
    p.ell(9, 11, 1.6, 1.3, 'eye'); p.ell(15, 11, 1.6, 1.3, 'eye')
    p.line(8, 16, 11, 17.5, 'eye', 1); p.line(13, 17.5, 16, 16.2, 'eye', 1)
    return p, {'horn': tri('#6a5a2a', '#c0a050', '#f0e0a0'), 'mask': tri('#2a6a2a', '#5ac04a', '#a8f080'), 'mask2': tri('#24502a', '#3e9a46', '#7ad070'), 'eye': hexc('#141018')}

def hades():
    # 어둠의 투구와 푸른 넋
    p = Pic(24, 24)
    p.ell(12, 13, 7, 7.5, 'helm')
    p.rect(5, 13, 19, 20, 'helm')
    p.rect(9, 11, 15, 20, 'slot')
    p.rect(11, 14, 13, 21, 'helm')
    p.poly([(9, 6), (12, 1), (15, 6)], 'crest')
    p.ell(18.5, 6, 2.2, 2.6, 'soul'); p.ell(17, 3.5, 1, 1.3, 'soul')
    return p, {'helm': tri('#1a1a2a', '#3e3e58', '#7070a0'), 'slot': hexc('#0a0810'), 'crest': tri('#5a1a2a', '#a03a4a', '#e07080'), 'soul': tri('#4a90c0', '#90e0ff', '#ffffff')}

for name, realm, fn in (('huginn', 'norse', huginn), ('hephaestus', 'greek', hephaestus), ('loki', 'norse', loki), ('hades', 'greek', hades)):
    pic, pal = fn()
    im = stamp(base(realm), pic, pal)
    im.save(os.path.join(ICON, 'relic_%s.png' % name))
    print('relic_%s.png' % name)
