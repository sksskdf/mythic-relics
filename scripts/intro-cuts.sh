#!/bin/sh
# 스토리보드의 컷 열다섯 장과, 한 장에 모은 그림을 뽑는다: sh scripts/intro-cuts.sh <나올 폴더>
set -e
out=$1; tmp=$out/.tmp
rm -rf "$tmp"; mkdir -p "$out/컷"
node scripts/intro-shots.mjs at "$tmp" 1.75,4.6,6.7,9.25,11.4,13.02,16.0,17.55,19.0,19.55,21.36,24.05,25.2,28.75,30.75
i=1; for f in "$tmp"/*.jpg; do cp "$f" "$out/컷/$(printf %02d $i).jpg"; i=$((i+1)); done
rm -rf "$tmp"
printf '%s\n' '밤숲길에 누워 있다' '정신을 차리고 일어난다' '주변을 살핀다' '느낌표와 함께 놀란다' '거대한 곰과 마주친다' '걸음마다 땅이 울린다' '화면 표시가 떠오른다' '밀려도 다치지 않는다' '크게 들고 오래 겨눈다' '내려치기를 피한다' '빈 주먹을 휘두른다' '곰이 무너지며 책이 나온다' '금빛 책이 떨어진다' '책을 끼면 책 메뉴가 뜬다' '첫 무리와 맞붙는다' > "$out/글.txt"
python scripts/intro-sheet.py "$out/컷" "$out/한장.png" 5 512 "$out/글.txt"
