"""그림 여러 장을 한 장에 모은다. 글이 있으면 그림마다 아래에 한 줄씩 적는다
python scripts/intro-sheet.py <폴더> <나올 그림> [줄마다 몇 장] [한 장의 너비] [글 파일]"""
import glob, sys
from PIL import Image, ImageDraw, ImageFont
folder, out = sys.argv[1:3]
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4
W = int(sys.argv[4]) if len(sys.argv) > 4 else 480
words = open(sys.argv[5], encoding='utf8').read().split('\n') if len(sys.argv) > 5 else None
fs = sorted(glob.glob(folder + '/*.jpg'))
first = Image.open(fs[0]); H = W * first.height // first.width
gap, line = (16, 52) if words else (0, 0)
im = Image.new('RGB', ((W + gap) * cols + gap, (H + line + gap) * -(-len(fs) // cols) + gap), '#0a101c')
draw = ImageDraw.Draw(im)
font = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 25) if words else None
for i, f in enumerate(fs):
    x, y = gap + i % cols * (W + gap), gap + i // cols * (H + line + gap)
    im.paste(Image.open(f).resize((W, H), Image.LANCZOS), (x, y))
    if words: draw.text((x + 4, y + H + 8), f'{i + 1}  {words[i]}', font=font, fill='#eef3fa')
im.save(out)
