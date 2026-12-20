import sys
from PIL import Image, ImageDraw
out = sys.argv[1]; files = sys.argv[2:]
cols = 2; w, h = 640, 360
rows = (len(files) + 1) // 2
S = Image.new('RGB', (cols * w, rows * (h + 16)), (255, 255, 255))
d = ImageDraw.Draw(S)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((w, h))
    x, y = (i % cols) * w, (i // cols) * (h + 16)
    S.paste(im, (x, y + 16)); d.text((x + 4, y + 2), f, fill=(0, 0, 0))
S.save(out)
