# 인수인계

> 마지막으로 고친 날: 2026-12-16

## 지금

v5: v4(`feature/rebuild-relic-loop`, 제단 → 3분 원정 → 결과 화면) 위에서 디아블로식으로 이어진 한 세계로 바꿨다. 작업 브랜치는 `claude/project-thread-6x720t`, 초안 PR #240(기준 `feature/rebuild-relic-loop`). main에는 아직 병합하지 않았다.

- 세계 배치는 `src/game/map.ts`, 규칙은 `run.ts`·`meta.ts`, 숫자는 `src/data/`
- 그림은 `src/render/`: 땅 `ground.ts`, 성소·문·수호자의 터 `landmarks.ts`, 지역별 겉모습 `looks.ts`, 색 돌리기 `tone.ts`, 화면과 연출 `scene.ts`, 제단 `altar.ts`, 아이콘 `icons.ts`
- 화면 흐름·HUD·제단 창·쓰러짐 카드는 `src/main.ts`, 스타일은 `src/ui/theme.css`
- 개발용 주소: `?fresh`(새 저장), `?world`(바로 세계), `?at=N`(N번째 지역 성소에서 시작)
- 퀄리티는 따로 띄운 엄격한 검토자가 매긴다(`DESIGN.md` 6장). 12차에서 6.67점, 모두 6점 이상이지만 평균 7점에 못 미친다
- 이 환경에는 크롬을 설치할 수 없어 스크린숏은 Electron + playwright-core로 찍었다(`.scratch/`, 저장소에 넣지 않음)
- GitHub 결제가 12-08부터 잠겨 있어 CI와 Pages가 돌지 않는다. 검사는 로컬에서 `npm run build && npx vitest run && node scripts/smoke.mjs`로 했다

- 2026-12-16 현우가 시험판을 해 보고 준 세 가지를 고쳤다: 맞은 티(붉은 번쩍임·흔들림·붉은 숫자·밀려남), 제단 창 닫기(X·바깥 누르기·Esc·다시 여는 단추), 유물은 레벨업이 아니라 정예·수호자·숨은 유적의 시험에서만(`DESIGN.md` 2장)

## 사용자에게 받을 것

- 바뀐 유물 얻는 방식(정예·수호자·숨은 유적)이 원한 무게인지
- 남은 큰 일(`DESIGN.md` 7장, 그림 쪽)을 이어 할지

## 다음 할 일 (후보)

`DESIGN.md` 7장.
