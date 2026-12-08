# 인수인계

> 마지막으로 고친 날: 2026-12-08

## 지금

v4로 새로 만들었다 (`feature/rebuild-relic-loop`). 사용자가 v3를 해 보고 "재미가 없다"고 했고, 원래 원한 재미(유물을 모아 힘을 열고 빌드를 짬, 단순한 그래픽, 되풀이할수록 강해짐)만 남기고 "전부 다시 만들라"고 했다.

- 원정·유물·제단 규칙은 `src/game/run.ts`·`meta.ts`, 숫자는 `src/data/`
- 그림은 `src/render/`(픽셀 그림 `sprites.ts`, 땅 `ground.ts`, 원정 화면 `scene.ts`, 제단 그림 `altar.ts`), 소리는 `src/audio/audio.ts`, 화면 흐름과 HUD는 `src/main.ts`, 스타일은 `src/ui/theme.css`
- 봇(`src/dev/bot.ts`)으로 성장 곡선을 테스트한다: 첫 승리 5~6분, 깊이 4 약 20분, 깊이 5에서 벽
- 옛 코드는 git 기록에, 옛 기획 문서는 `docs/archive/v1/`

## 사용자에게 받을 것

- 해 보고 계속 하고 싶은지, 아니라면 어디서 손이 멈췄는지
- 휴대폰에서의 손맛과 소리

## 다음 할 일 (후보)

`DESIGN.md` 6장.
