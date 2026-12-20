import sys
from PIL import Image
for f in sys.argv[1:]:
    im = Image.open(f).convert('RGB'); W, H = im.size; px = im.load()
    def full(y):
        n = sum(1 for x in range(0, W, 4) if max(px[x, y]) < 20)
        return n >= (W // 4) * 0.97
    top = 0
    while top < H and full(top): top += 1
    bot = 0
    while bot < H and full(H - 1 - bot): bot += 1
    print(f, 'top_dark_rows', top, 'bottom_dark_rows', bot)
