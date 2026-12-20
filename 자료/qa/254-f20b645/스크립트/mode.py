import sys
from collections import Counter
from PIL import Image
f, hx, hy = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
huds = [(0,0,1280,14),(0,0,335,155),(1110,0,1280,105),(520,85,770,150)]
im = Image.open(f).convert('RGB'); W, H = im.size; px = im.load(); c = Counter()
for y in range(0, H):
    for x in range(0, W):
        if any(l <= x < r and t <= y < b for l, t, r, b in huds): continue
        if (x-hx)**2 + (y-hy)**2 > 300*300: c[px[x, y]] += 1
tot = sum(c.values())
print(f, [(k, round(v/tot*100, 1)) for k, v in c.most_common(3)])
