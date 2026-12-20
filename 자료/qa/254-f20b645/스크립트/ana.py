"""Pillow 로 따로 잰다.
사용: python ana.py <png> <heroX> <heroY> [--hud l,t,r,b ...]
- darkest: 주인공 둘레 100x100 과 HUD 사각형을 뺀 세계에서 가장 어두운 픽셀(세 채널 가운데 큰 값이 가장 작은 것), 40 아래 수
- far300: 주인공에서 300px 넘게 떨어진(HUD 밖) 픽셀의 채널별 중앙값, 그 가운데 눈 바닥 같은 밝은 푸른 쪽(b>g>r, b>100) 만의 중앙값은 막 없는 판에서만 뜻이 있다
- pillar: 주인공 위쪽 세로 띠(가로 ±12, 주인공 위 40~300px)의 평균 밝기와, 같은 높이 좌우 60px 떨어진 띠의 평균 밝기
"""
import sys, json, statistics
from PIL import Image

f = sys.argv[1]; hx = int(sys.argv[2]); hy = int(sys.argv[3])
huds = []
if '--hud' in sys.argv:
    for s in sys.argv[sys.argv.index('--hud') + 1:]:
        huds.append(tuple(int(v) for v in s.split(',')))
im = Image.open(f).convert('RGB')
W, H = im.size
px = im.load()
def inhud(x, y):
    return any(l <= x < r and t <= y < b for l, t, r, b in huds)
dk = 999; darkest = None; under40 = 0; far = [[], [], []]
for y in range(H):
    for x in range(W):
        if hx - 50 <= x < hx + 50 and hy - 50 <= y < hy + 50: continue
        if inhud(x, y): continue
        r, g, b = px[x, y]
        m = max(r, g, b)
        if m < dk: dk = m; darkest = (r, g, b)
        if m < 40: under40 += 1
        if (x - hx) ** 2 + (y - hy) ** 2 > 300 * 300:
            far[0].append(r); far[1].append(g); far[2].append(b)
med = [statistics.median_low(c) for c in far] if far[0] else None
def lum(x0, x1, y0, y1):
    s = 0; n = 0
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0), min(W, x1)):
            r, g, b = px[x, y]; s += 0.299 * r + 0.587 * g + 0.114 * b; n += 1
    return round(s / n, 1) if n else None
pillar = {'center': lum(hx - 12, hx + 12, hy - 300, hy - 40), 'left': lum(hx - 72, hx - 48, hy - 300, hy - 40), 'right': lum(hx + 48, hx + 72, hy - 300, hy - 40)}
print(json.dumps({'file': f, 'size': [W, H], 'darkest': darkest, 'under40': under40, 'far300_n': len(far[0]), 'far300_median': med, 'pillar': pillar}))
