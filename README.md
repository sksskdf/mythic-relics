# MYTHIC RELICS

신화 속 유물을 모아 힘을 열고, 빌드를 짜고, 원정을 되풀이할수록 강해지는 짧은 액션 게임입니다.
공격은 저절로 나가고, 플레이어는 움직이면서 레벨이 오를 때마다 유물을 고릅니다.

## 한 판의 흐름

1. **원정 (3분 남짓):** 2분을 버티면 그 깊이의 수호자가 나온다. 수호자의 붉은 원은 피한다.
2. **유물과 빌드:** 레벨이 오르거나 정예가 떨군 상자를 열면 북유럽·그리스 유물 중 하나를 고른다. 같은 신화권을 2개·4개 모으면 묶음 효과, 짝이 맞는 두 유물을 함께 들면 시너지가 열려 싸우는 모습이 바뀐다.
3. **제단:** 원정에서 얻은 신앙을 바쳐 힘·몸·민첩·신앙·시작 유물·넓은 선택을 영구히 올린다.
4. **더 깊이:** 수호자를 처음 이기면 별(모든 피해와 신앙 ×1.25)을 얻고, 다음 깊이와 새 유물이 열린다. 깊을수록 신앙이 곱으로 쌓인다.

자세한 기획은 `DESIGN.md`, 지금 상태와 다음 할 일은 장부(`workspace` 브랜치의 `장부.md`), 일하는 순서는 `CLAUDE.md`.

## 개발

- 기술: TypeScript + Vite, 2D 캔버스 픽셀 그림(코드로 찍음), 코드로 합성한 소리, Electron 창
- `npm run setup`: 의존성 설치 (이 컴퓨터의 운영체제에 맞는 바이너리를 받는다). Electron 창으로 띄우려면 `npm run setup -- --electron`
- `pnpm dev` (또는 `npm run dev`): 개발 서버를 띄우고 Electron 창으로 실행
- `pnpm dev:web`: 브라우저로 실행
- `pnpm app`: 빌드한 뒤 Electron으로 실행
- `npm run check`: 타입 검사, 빌드, 단위 테스트(봇 성장 곡선 포함), 브라우저 스모크
- `npm run shots`: 검토용 스크린숏 22장 (`test-results/review/`)
- `npm run sim`: 봇이 처음부터 원정을 되풀이해 첫 승리 시간과 30분 깊이를 잰다
- 점검용 주소: `?fresh`(새로 시작), `?autoplay`(봇이 플레이), `?autoplay&fast`(4배속)

main에 병합하면 GitHub Pages(https://sksskdf.github.io/mythic-relics/)에 올라간다.

## 글꼴

갈무리(Galmuri) 글꼴, SIL Open Font License 1.1 (`src/fonts/OFL.md`).
