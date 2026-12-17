# 사용: python3 scripts/art/ui.py
# HUD 그림 단추: 영웅 창을 여는 유물 주머니(24×24)를 src/assets/img/icon/ui_satchel.png에 쓴다
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from px import Pic, hexc, tri
from relics2 import ICON

LEATH = tri('#4a2414', '#8a4e28', '#c88a4a')
FLAP = tri('#3a1a10', '#6e3a1e', '#a86a38')
GOLD = tri('#7a4a10', '#e0a838', '#fff0a0')
GEM = tri('#1a4a7a', '#4ab0ff', '#d8f4ff')

def satchel():
    p = Pic(24, 24)
    # 주머니 몸통
    p.poly([(5, 10), (19, 10), (21, 15), (19.5, 21), (4.5, 21), (3, 15)], 'body')
    # 묶은 목과 끈
    p.poly([(9, 7), (15, 7), (16.5, 10), (7.5, 10)], 'flap')
    p.poly([(8, 4), (16, 4), (15, 7), (9, 7)], 'body')
    p.rect(8, 8, 16, 9, 'cord')
    p.line(16, 9, 19, 12, 'cord', 1)
    p.line(16, 9, 18, 13, 'cord', 1)
    # 앞에 박힌 신의 문장(파란 돌을 금테가 두른다)
    p.ell(12, 15.5, 3.4, 3.2, 'cord')
    p.ell(12, 15.5, 2.0, 1.9, 'gem')
    # 주머니 밖으로 삐져나온 유물 빛
    p.put(11, 3, 'gem'); p.put(12, 2, 'gem'); p.put(14, 3, 'cord')
    return p, {'body': LEATH, 'flap': FLAP, 'cord': GOLD, 'gem': GEM}

if __name__ == '__main__':
    pic, pal = satchel()
    pic.render(pal).save(os.path.join(ICON, 'ui_satchel.png'))
    print('ui_satchel')
