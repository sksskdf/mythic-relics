# 사용: python3 scripts/art/gear.py
# 장비 그림(24×24, 모양마다), 클래스·승천 문장(24×24), 신의 불씨, 쇳조각을 src/assets/img/icon에 쓴다
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image
from px import Pic, hexc, tri
from relics2 import base, stamp, ICON

IRON = tri('#3a3a4a', '#8a90a4', '#d8dcea')
WOOD = tri('#3a2210', '#7a4a22', '#b07a40')
GOLD = tri('#7a4a10', '#e0a838', '#fff0a0')
LEATH = tri('#4a2a16', '#8a5a30', '#c08a50')

def sword():
    p = Pic(24, 24)
    p.line(6, 18, 18, 6, 'blade', 3)
    p.line(7, 13, 11, 17, 'guard', 2)
    p.line(4, 20, 6.5, 17.5, 'grip', 2)
    p.ell(3.5, 20.5, 1.3, 1.3, 'pom')
    return p, {'blade': IRON, 'guard': GOLD, 'grip': LEATH, 'pom': GOLD}

def axe():
    p = Pic(24, 24)
    p.line(6, 20, 16, 5, 'haft', 2)
    p.poly([(13, 4), (21, 3), (22, 10), (17, 12), (14, 9)], 'head')
    p.poly([(21, 3), (22.5, 6), (22, 10), (20.5, 6)], 'edge')
    return p, {'haft': WOOD, 'head': IRON, 'edge': tri('#8a90a4', '#e8ecf8', '#ffffff')}

def spear():
    p = Pic(24, 24)
    p.line(4, 21, 17, 8, 'haft', 2)
    p.poly([(16, 6), (21.5, 2.5), (18, 9), (15.5, 9.5)], 'tip')
    p.line(14, 10, 16, 12, 'band', 2)
    return p, {'haft': WOOD, 'tip': IRON, 'band': GOLD}

def hammer():
    p = Pic(24, 24)
    p.line(5, 20, 13, 10, 'haft', 2)
    p.poly([(9, 5), (16, 2), (21, 9), (14, 12)], 'head')
    p.poly([(16, 2), (17.5, 3.5), (11, 6.5), (9, 5)], 'shine')
    return p, {'haft': WOOD, 'head': IRON, 'shine': tri('#8a90a4', '#c8ccd8', '#ffffff')}

def armor(main, trim, pattern):
    p = Pic(24, 24)
    p.poly([(5, 5), (9, 4), (12, 6), (15, 4), (19, 5), (21, 10), (18, 11), (18, 20), (6, 20), (6, 11), (3, 10)], 'body')
    p.poly([(9, 4), (12, 8), (15, 4), (13.5, 3.5), (12, 5), (10.5, 3.5)], 'trim')
    p.rect(6, 17, 18, 19, 'trim')
    if pattern == 'chain':
        for y in range(8, 17, 2):
            for x in range(7 + (y // 2) % 2, 18, 2): p.dot(x, y, hexc('#2a2a36'))
    if pattern == 'scale':
        for y in range(9, 17, 3):
            for x in range(7 + (y // 3) % 2 * 2, 18, 4): p.ell(x + 1, y, 1.6, 1.4, 'scale')
    if pattern == 'plate':
        p.line(12, 8, 12, 16, 'trim', 1)
        p.ell(12, 11, 3.2, 2.2, 'boss')
    return p, {'body': main, 'trim': trim, 'scale': tri('#1c5a4a', '#3a9a7a', '#80e0b0'), 'boss': GOLD}

def amulet():
    p = Pic(24, 24)
    for k in range(0, 17):
        a = math.pi * (0.05 + 0.9 * k / 16)
        p.put(12 + math.cos(a) * 8, 3 + math.sin(a) * 9, 'chain')
    p.poly([(12, 9), (17, 14), (12, 21), (7, 14)], 'gem')
    p.poly([(12, 9), (14, 12), (12, 14), (10, 12)], 'shine')
    return p, {'chain': GOLD, 'gem': tri('#1a4aa0', '#3a8af0', '#a0d8ff'), 'shine': tri('#a0d8ff', '#e0f4ff', '#ffffff')}

def ring():
    p = Pic(24, 24)
    p.ell(12, 14, 7, 6, 'band')
    for y in range(24):
        for x in range(24):
            if ((x + .5 - 12) / 4.4) ** 2 + ((y + .5 - 14.5) / 3.6) ** 2 <= 1: p.m[y][x] = None
    p.ell(12, 7, 3.4, 3, 'gem')
    p.dot(11, 6, hexc('#ffe0e0'))
    return p, {'band': GOLD, 'gem': tri('#8a1a2a', '#e03a4a', '#ffa0a0')}

def rune():
    p = Pic(24, 24)
    p.poly([(7, 4), (17, 3), (20, 12), (16, 21), (6, 20), (4, 11)], 'stone')
    p.line(12, 6, 12, 18, 'glyph', 1)
    p.line(12, 8, 16, 11, 'glyph', 1)
    p.line(12, 12, 8, 15, 'glyph', 1)
    return p, {'stone': tri('#2a2a3a', '#5a5a74', '#9a9ab8'), 'glyph': tri('#3ac0e0', '#7ae8ff', '#e0ffff')}

def ember():
    p = Pic(24, 24)
    p.poly([(12, 2), (17, 9), (18, 15), (14, 21), (10, 21), (6, 15), (7, 9), (10, 11)], 'out')
    p.poly([(12, 9), (15, 14), (13, 19), (11, 19), (9, 14)], 'in')
    return p, {'out': tri('#a02a10', '#ff7a2a', '#ffd060'), 'in': tri('#ffd060', '#fff0a0', '#ffffff')}

def ore():
    p = Pic(24, 24)
    p.poly([(4, 15), (9, 8), (15, 9), (19, 14), (16, 20), (7, 20)], 'rock')
    p.poly([(12, 10), (15, 12), (13, 16), (10, 14)], 'metal')
    p.poly([(6, 17), (8, 15), (9, 18)], 'metal')
    return p, {'rock': tri('#2a2430', '#5a5060', '#8a8090'), 'metal': tri('#6a7088', '#c8d0e8', '#ffffff')}

def medal(col, glyph):
    """클래스 문장: 색 테 두른 둥근 판 위에 신의 상징"""
    p = Pic(24, 24)
    p.ell(12, 12, 11, 11, 'rim')
    p.ell(12, 12, 9, 9, 'disc')
    glyph(p)
    return p

def g_thor(p):
    p.rect(8, 6, 16, 11, 'sym'); p.rect(11, 11, 13, 19, 'sym2')
    p.line(15, 13, 18, 16, 'bolt', 1); p.line(18, 16, 16, 17, 'bolt', 1); p.line(16, 17, 19, 20, 'bolt', 1)
def g_odin(p):
    p.ell(12, 12, 5.5, 3.5, 'sym'); p.ell(12, 12, 2, 2, 'sym2'); p.line(6, 8, 18, 16, 'bolt', 1)
def g_loki(p):
    p.poly([(7, 6), (10, 10), (8, 12)], 'sym2'); p.poly([(17, 6), (14, 10), (16, 12)], 'sym2'); p.ell(12, 14, 4.5, 4.5, 'sym')
def g_athena(p):
    p.ell(12, 13, 5.5, 6, 'sym'); p.ell(12, 13, 2.5, 2.5, 'sym2'); p.poly([(10, 4), (12, 2.5), (16, 6), (12, 7)], 'bolt')
def g_poseidon(p):
    p.line(12, 6, 12, 19, 'sym', 2); p.line(8, 7, 8, 11, 'sym', 1); p.line(16, 7, 16, 11, 'sym', 1); p.line(8, 11, 16, 11, 'sym', 1)
def g_twins(p):
    p.ell(9.5, 12, 4, 4, 'bolt'); p.ell(14.5, 12, 4, 4, 'sym')
    for y in range(24):
        for x in range(24):
            if ((x + .5 - 16) ** 2 + (y + .5 - 10.5) ** 2) <= 9 and p.m[y][x] == 'sym': p.m[y][x] = 'disc'
def g_hades(p):
    p.ell(12, 12, 5, 5.5, 'sym'); p.rect(10, 11, 14, 17, 'sym2'); p.poly([(10, 5), (12, 2), (14, 5)], 'bolt')
def g_heph(p):
    p.poly([(6, 12), (18, 12), (16, 14), (14, 14), (14, 17), (16, 18), (8, 18), (10, 17), (10, 14), (8, 14)], 'sym'); p.ell(12, 9, 3, 2, 'bolt')
def g_zeus(p):
    # 굵은 번개 한 줄기와 아래의 작은 둥근 방패
    p.poly([(13, 3), (8, 12), (12, 12), (9, 20), (17, 9), (13, 9), (16, 3)], 'bolt')
    p.ell(16.5, 17, 2.5, 2.5, 'sym2')
def g_hermes(p):
    # 날개 달린 지팡이: 가운데 막대, 위 둥근 머리, 양옆 날개
    p.line(12, 7, 12, 20, 'sym2', 1); p.ell(12, 6, 2, 2, 'sym')
    p.poly([(11, 8), (5, 6), (7, 10), (11, 10)], 'sym'); p.poly([(13, 8), (19, 6), (17, 10), (13, 10)], 'sym')
    p.line(10, 13, 14, 15, 'bolt', 1); p.line(14, 13, 10, 15, 'bolt', 1)
def g_freyja(p):
    # 목걸이 줄과 가운데 꽃 한 송이
    for k in range(0, 9):
        a = math.pi * (0.1 + 0.8 * k / 8)
        p.put(12 + math.cos(a) * 7, 5 + math.sin(a) * 6, 'sym2')
    for dx, dy in ((0, -3), (3, 0), (0, 3), (-3, 0)): p.ell(12 + dx, 14 + dy, 2, 2, 'sym')
    p.ell(12, 14, 1.6, 1.6, 'bolt')
def g_valkyrie(p):
    # 비스듬한 창과 그 뒤의 날개 하나
    p.poly([(5, 15), (9, 8), (13, 6), (12, 10), (15, 9), (13, 13), (16, 13), (11, 17)], 'sym')
    p.line(7, 20, 18, 5, 'sym2', 1); p.poly([(17, 4), (20, 3), (19, 7)], 'bolt')
def g_asgard(p):
    p.poly([(5, 15), (7, 8), (10, 12), (12, 6), (14, 12), (17, 8), (19, 15)], 'sym'); p.rect(5, 15, 19, 18, 'sym')
def g_olympus(p):
    for x in (7, 11, 15): p.rect(x, 9, x + 2, 17, 'sym')
    p.poly([(5, 9), (12, 4), (19, 9)], 'sym2'); p.rect(5, 17, 19, 19, 'sym2')
def g_twilight(p):
    p.ell(12, 13, 5, 5, 'bolt'); p.rect(4, 13, 20, 20, 'disc')
    for x in range(5, 20, 3): p.line(x, 8, x - 1, 12, 'sym', 1)

CLS = {
    'thor': ('#ffd84a', g_thor), 'odin': ('#8fb6ff', g_odin), 'loki': ('#7be36a', g_loki), 'athena': ('#f4cc52', g_athena),
    'poseidon': ('#5fe0e8', g_poseidon), 'twins': ('#fff3b0', g_twins), 'hades': ('#c58bff', g_hades), 'hephaestus': ('#ff8a3a', g_heph),
    'zeus': ('#fff07a', g_zeus), 'hermes': ('#9ae8ff', g_hermes), 'freyja': ('#ffb0d0', g_freyja), 'valkyrie': ('#d8e4ff', g_valkyrie),
    'asgard': ('#ffe066', g_asgard), 'olympus': ('#fff6d0', g_olympus), 'twilight': ('#ff7a4a', g_twilight),
}

def shade_of(h, k):
    c = hexc(h)
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(v * k))) for v in c[:3])

out = []
for name, fn in (('sword', sword), ('axe', axe), ('spear', spear), ('hammer', hammer), ('amulet', amulet), ('ring', ring), ('rune', rune), ('ember', ember), ('ore', ore)):
    pic, pal = fn()
    pic.render(pal).save(os.path.join(ICON, 'gear_%s.png' % name)); out.append(name)
for name, main, trim, pat in (('leather', LEATH, WOOD, ''), ('chain', IRON, tri('#2a2a36', '#5a5e70', '#9aa0b0'), 'chain'), ('scale', tri('#1a3a3a', '#2a6a5a', '#5aa08a'), GOLD, 'scale'), ('plate', tri('#4a4e60', '#b0b6c8', '#f0f4ff'), GOLD, 'plate')):
    pic, pal = armor(main, trim, pat)
    pic.render(pal).save(os.path.join(ICON, 'gear_%s.png' % name)); out.append(name)
for name, (col, glyph) in CLS.items():
    pic = medal(col, glyph)
    pal = {'rim': tri(shade_of(col, 0.45), shade_of(col, 0.8), col), 'disc': tri('#140c20', '#241838', '#3a2a54'),
           'sym': tri(shade_of(col, 0.6), col, '#ffffff'), 'sym2': tri('#3a3a4a', '#9aa0b4', '#e8ecf8'), 'bolt': tri(shade_of(col, 0.7), '#fff0a0', '#ffffff')}
    pic.render(pal).save(os.path.join(ICON, 'class_%s.png' % name)); out.append(name)
print(' '.join(out))
