"""스토리보드를 보는 페이지 한 벌을 만든다: 영상 하나와 장면 그림. 옆에 둔 파일만 쓰므로 폴더째 옮겨도 열린다
python scripts/intro-view.py <영상 파일> <컷 폴더> <글 파일> <나올 폴더>"""
import glob, os, shutil, sys
from PIL import Image

film, cuts, words, out = sys.argv[1:5]
words = [w for w in open(words, encoding='utf8').read().split('\n') if w]
os.makedirs(out + '/img', exist_ok=True)
os.makedirs(out + '/fonts', exist_ok=True)
kind = os.path.splitext(film)[1][1:]
shutil.copy(film, f'{out}/intro.{kind}')
for name in ('Regular', 'SemiBold', 'Bold'):
    shutil.copy(f'src/fonts/pretendard/Pretendard-{name}.subset.woff2', out + '/fonts/')
shutil.copy('src/fonts/pretendard/LICENSE.txt', out + '/fonts/')
cards = []
for i, f in enumerate(sorted(glob.glob(cuts + '/*.jpg'))):
    name = f'{i + 1:02d}.webp'
    Image.open(f).save(f'{out}/img/{name}', quality=82, method=6)
    cards.append(f'      <li><img src="img/{name}" width="1280" height="720" loading="lazy" alt="" /><p><b>{i + 1}</b>{words[i]}</p></li>')
    if i == 8:
        Image.open(f).save(f'{out}/img/cover.webp', quality=82, method=6)
face = lambda name, weight: f"@font-face {{ font-family: Pretendard; font-weight: {weight}; font-display: swap; src: url('fonts/Pretendard-{name}.subset.woff2') format('woff2') }}"
page = f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>밤숲 데모: 인트로 스토리보드</title>
<meta name="claude:search" content="밤숲 데모가 시작되는 장면의 초안. 쓰러져 있던 주인공이 깨어나 거대한 곰과 첫 싸움을 하고, 곰이 떨어뜨린 책을 끼면서 게임이 시작된다. 30초 남짓한 영상 하나와 장면 그림 열다섯 장이 있다." />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
{face('Regular', 400)}
{face('SemiBold', 600)}
{face('Bold', 700)}
* {{ box-sizing: border-box; margin: 0 }}
html {{ color-scheme: dark; background: #070c16 }}
body {{ font: 400 17px/1.4 Pretendard, 'Malgun Gothic', sans-serif; color: #eef3fa }}
main {{ max-width: 1280px; margin: 0 auto; padding: 0 16px 48px }}
.film {{ min-height: 100svh; display: grid; place-items: center }}
.screen {{ position: relative; width: min(100%, calc((100svh - 32px) * 16 / 9)); border-radius: 12px; overflow: hidden; background: #000 }}
video {{ display: block; width: 100%; aspect-ratio: 16 / 9 }}
.play {{ position: absolute; inset: 0; width: 100%; border: 0; background: #070c1640; color: inherit; cursor: pointer; display: grid; place-items: center }}
.play span {{ width: 88px; height: 88px; border-radius: 50%; background: #f4f7fc; display: grid; place-items: center }}
.play svg {{ width: 38px; height: 38px; margin-left: 7px; fill: #0b1424 }}
.play:focus-visible {{ outline: 4px solid #f4f7fc; outline-offset: -8px }}
.play[hidden] {{ display: none }}
ul {{ list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 24px 16px }}
li img {{ display: block; width: 100%; height: auto; border-radius: 8px }}
li p {{ font-weight: 600; padding-top: 8px }}
li b {{ display: inline-block; min-width: 1.6em; font-weight: 700; color: #93a5c0 }}
</style>
</head>
<body>
<main>
  <section class="film">
    <div class="screen">
      <video src="intro.{kind}" poster="img/cover.webp" preload="metadata" playsinline muted></video>
      <button class="play" type="button" aria-label="영상 틀기"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.5v19a1 1 0 0 0 1.5.9l15-9.5a1 1 0 0 0 0-1.8l-15-9.5a1 1 0 0 0-1.5.9z" /></svg></span></button>
    </div>
  </section>
  <ul>
{chr(10).join(cards)}
  </ul>
</main>
<script>
  const video = document.querySelector('video')
  const play = document.querySelector('.play')
  play.addEventListener('click', () => {{
    play.hidden = true
    video.controls = true
    video.play()
    video.focus()
  }})
  video.addEventListener('ended', () => {{
    video.controls = false
    play.hidden = false
  }})
</script>
</body>
</html>
"""
open(out + '/index.html', 'w', encoding='utf8', newline='\n').write(page)
total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(out) for f in fs)
print(f'{out}: {total / 1e6:.1f}MB')
