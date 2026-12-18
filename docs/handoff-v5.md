# 인계 노트: v5 빌드 순환 재설계 (2026-12-17)

브랜치 `claude/project-thread-6x720t`, 초안 PR #240 (→ `feature/rebuild-relic-loop`). main 병합·배포 금지, PR 240에만 푸시.
설계는 `DESIGN.md` 8장(빌드 순환)이 기준이다. 먼저 8장을 통째로 읽는다.

## 무엇을 하는 중인가

현우가 요툰헤임까지 해 보고 준 피드백(12/17 14:08·14:10 KST)을 최우선으로 한다.

- 주된 재미 = 유물과 유물의 조합, 클래스 발현이 서로 순환하며 빌드를 만드는 재미
- 끝 레벨 유물 둘을 합쳐 클래스(메긴교르드 + 묠니르 → 토르의 힘), 클래스끼리 다시 승천 (Pit x Ball·뱀서 진화 참고)
- 지금 받는 효과·빌드를 한눈에 보는 화면
- 장착 아이템과 장비·클래스에 따른 겉모습 변화
- 지역마다 갈림길·숨은 길 더, 신단은 그냥 유물이 아닌 다른 보상
- 해상도: 다 너무 커 보인다 → 픽셀 그림은 지키고 확대 배율을 낮춘다
- 마을 = 집에 돌아와 쉬고 채비하는 곳: 대장간·전당·보관함 같은 시설 여럿, 아늑하게

## 진행 상황 (2026-12-17 저녁, 브랜치 `claude/project-thread-ehzb1s`)

남은 단계 1~10을 모두 마쳤다. 커밋은 `claude/project-thread-ehzb1s`에 있고, 초안 PR로 `claude/project-thread-6x720t`(PR 240의 브랜치)에 합치게 올렸다. main 병합·배포는 하지 않았다.

- 봇 멈춤 고침(곁길 BFS 길찾기), 첫 수호자 체력 ×0.72 → 성장 곡선 테스트 통과
- 고르기 카드(합성·승천·단련·장비·불씨), 사건 알림, 영웅 창(B/Tab·HUD 유물 주머니 그림, 영웅·도감 탭, 보관함·전당에서도 열림), 마을 시설 창 셋(대장간·신들의 전당·보관함), `src/ui/panels.ts`
- 마을 건물 그림 `scripts/art/town.py` → `src/assets/img/town/`, 마을 꾸밈 다시 놓기(`TOWN_DECO`), 건물 자리는 못 걷게, 건물 위 이름표
- 클래스 겉모습(머리 장식·망토·방패·앞치마·후광), 발현하면 발밑 기운과 빛깔 테두리, 장비 겉모습(창·도끼·망치, 등급 색, 갑옷 띠), 새 효과(벼락·불 터짐·기둥·운석·방패 거품·합성 빛기둥)
- 해상도: 가로 `Math.min(W,H)/270`, 세로 `W/215`
- 합성 짝 끌어오기(짝 유물이 있으면 고르기 상자에 65%), 봇 빌드 고르기, `DESIGN.md` 5장
- 쓰러짐 카드에 이번 목숨에서 챙긴 장비·쇳조각, 체력 표시가 최대치를 넘지 않게, 레벨 띠는 화면 위쪽, 신앙은 '빌드' 단추 아래
- 엄격한 검토 6.38 → 6.54(모두 6점 이상, 7점 못 넘김). 다음 후보는 `DESIGN.md` 7장 끝 세 줄
- 검토용 스크린숏 한 벌: `npm run build`, 미리보기 서버(포트 4300)를 띄운 뒤 `bash scripts/shots/review-set.sh` (`O=` 로 저장 폴더)

## 적대적 검토 뒤 고친 것 (2026-12-18, 브랜치 `claude/project-thread-knk9hr` → PR 241의 브랜치)

현우가 "적대적 리뷰어를 두고 현재까지의 완성을 리뷰"를 맡겼고(평균 5.1, `mythic-relics-v5-shots/r27-적대리뷰/리뷰.md`), 꼽힌 셋을 "셋 다 진행"으로 고쳤다.

- 기본 길에서도 한 목숨에 합성: 공명(짝을 함께 가진 유물은 고를 때 +1단계, `RESONANCE`), 클래스 피해 ×1.2(`CLASS_DMG`), 수호신 2단계(`PATRON_LEVEL`), 처음 발현한 클래스를 저절로 수호신으로. 봇이 다시 일어날 때 제단 강화만큼의 깊이로 건너가게(`botRevive`). 테스트 `tests/balance.test.ts`의 '합성 순환'
- 휴대폰 고르기 카드: 그림 칸 말고는 모두 오른쪽 칸(`.pcard > :not(.icwrap)`), 갈림길 안내가 둘이면 짝을 가진 쪽만, 창이 열린 뒤 0.4초 동안 누름을 무시
- 갈림길 클래스 넷(제우스·헤르메스·프레이야·발키리), `classesOf`, `run.fused`는 이제 그 유물이 들어간 클래스 id. 승천 짝 고르기 `ascendables`·`ascPair`. 문장 아이콘은 `scripts/art/gear.py`, 머리 장식·망토는 `src/render/scene.ts`
- 지역 배율은 그대로 뒀다(`DESIGN.md` 5장 2026-12-18 줄)

### 둘째 검토(5.33) 뒤: 고르기가 결과를 바꾸게 (현우 "진행해")

다시 검토(`mythic-relics-v5-shots/r28-합성순환/리뷰.md`)에서 꼽힌 셋을 고쳤다.
- 처음 나오는 유물 넷 → 여덟(`relics.ts`의 unlock 0), 처음부터 될 수 있는 신 넷(토르·제우스·아테나·발키리)
- 공명은 단계 +1만: 고르기 카드 앞자리 차지를 없애고, 짝 끌어오기 65% → 40%(`MATE_PULL`)
- 갈림길 맹세: `forkPending`·`vow`·`closed`, 고르기 'vow'(합성 창 자리에 '갈림길' 제목), '나중에'는 `forkLater`
- 수호신은 첫 유물 하나를 3단계로(`PATRON_LEVEL`, 둘을 주면 목숨마다 같은 신만 나왔다)
- 승천마다 힘이 다름(`ASC_FX`), 섞임 클래스는 어느 쪽 승천에도(`inRealm`), 승천 카드는 짝마다(`ascOptions`), 고른 짝은 끝까지 각성
- 휴대폰에서 합성·승천·갈림길 카드의 설명 줄(.awk)과 짝을 가진 쪽 합성 안내 둘째 줄을 다시 보임
- 시뮬은 `.scratch/sim/sim.test.ts`(커밋 안 함)

### 셋째 검토(5.67) 뒤: 짝·맹세 대가·승천 균형 (현우 "진행해")

다시 검토(`mythic-relics-v5-shots/r29-고르기/리뷰.md`)에서 꼽힌 넷을 고쳤다.
- 제우스 = 아이기스 + 크로노스의 모래시계(그리스), 헤르메스 = 신발 + 니케의 날개. 묠니르는 토르만, 첫 갈림길은 니케의 날개(아테나/헤르메스)
- 아르테미스의 달빛을 처음부터(unlock 0): 처음 유물 아홉, 처음 될 수 있는 신 다섯(토르·아테나·헤르메스·쌍둥이 신·발키리)
- 합성 이득: 두 유물 효과 7단계까지(`FUSED_POWER`), 클래스 피해 ×1.35(`CLASS_DMG`), 짝 끌어오기 55%(`MATE_PULL`), 짝을 2단계까지 키우면 나머지 짝이 반드시 카드에(`MATE_SURE`)
- 맹세: 짝 하나만 가져도 묻고(`VOW_LEVEL` 1), 고른 신의 짝 +1(없으면 새로 얻음), 그 신은 합성하면 각성 2단계(`VOW_AWAKE`). 대가는 버린 신의 짝 −1단계와 그 유물을 쓰는 신 닫힘(`vowCost`). 카드에 초록·빨강 두 줄
- 승천 균형: 아스가르드 피해 ×1.8, 황혼 대기 시간 −20%(`ASC_FX`)
- 봇: 길에서 20초 막히면 내리막으로 끌고, 40초면 길 다음 점으로 옮김(봇만), 수호자 앞에서 물러서기는 목숨·지역마다 두 번까지. 게임 버그: `wakePack`에서 남은 무리 수가 무리 크기를 넘어 쌓이던 것

## 처음 인계 때 끝나 있던 것

- `DESIGN.md` 8장: 순환도, 합성·각성·승천 규칙, 클래스 8개·승천 3개 표, 무엇이 남고 무엇이 사라지는지, 마을 시설, 곁길, 영웅 창, 해상도
- `src/data/classes.ts` (새 파일): 클래스 8개(재료 유물 둘·각성 설명·겉모습·색), 상수(합성 5단계, 불씨로 4단계, 합친 힘 6단계, 각성 처치 120·360, 승천 ×1.5 피해·재사용 −25%), `ascensionFor`
- `src/data/gear.ts` (새 파일): 장비 칸 3(무기·갑옷·장신구), 등급 4, 모양별 이름, 덧붙는 능력(유물 +1 포함), `rollItem`, 강화·녹이기 값, `gearStats`
- `src/game/meta.ts`: 남는 것(found·asc·patron·bag·eq·ore·uid), 장비가 기본 능력치에 곱해짐, `addItem`(빈 칸이면 바로 참, 가방이 차면 가장 약한 것 녹임)·`equip`·`meltItem`·`plusItem`·`craftItem`
- `src/game/map.ts`: 마을 폭 720, 시설 자리 4곳(`facilities`: 제단·대장간·전당·보관함), 지역마다 보물 숲(상자 + 지키는 무리)과 좁은 비밀 신단 길(`chests`, `secrets`)
- `src/game/run.ts`: 규칙 전부
  - 합성(`fusable`·`fuse`·`checkFuse`, 고르기 상자 맨 앞에 'fuse'), 각성(`awaken`, 처치마다), 승천(`ascendable`·`ascend`)
  - 합쳐진 유물은 칸을 비우고 6단계 힘으로 계속 작동(`pw`, `refreshPower`), 효과 읽기는 `this.pw.*`
  - 클래스 동작 `classActs()`(토르 벼락 내려치기, 오딘 까마귀, 아테나 방패, 포세이돈 물결, 쌍둥이 달빛, 헤파이스토스 불 터짐, 승천별 6초 기술)
  - 보상: 유적 = 유물/단련 +2/장비, 신단 = 불씨/단련/좋은 장비 (`rewards()`), 가진 유물이 고르기 상자의 절반 이상
  - 장비 떨굼(정예 15%·수호자 확정), 쇳조각, 상자(`chests`), 비밀 신단 시험(`secretWave`, 강한 정예 + 7)
  - 새 사건: fuse·awake·ascend·thunder·shield·burst·pillar·meteor·gear·ore·chest·ember
- 그림 `scripts/art/gear.py` → `src/assets/img/icon/gear_*.png`(무기 4·갑옷 4·장신구 3·불씨·쇳조각), `class_*.png`(클래스 8·승천 3). 아직 `src/render/icons.ts`에 등록 안 함
- `src/main.ts`: 새 고르기 카드는 **임시 모양**(`pickLabel`, 이름만 나오는 카드). 제목 `PICK_TITLE`에 shrine·fuse 추가
- `src/dev/bot.ts`: 봇이 승천 > 합성 > 짝 효과 > 새 유물 순으로 고르고 '나중에'는 피함
- 스크린숏 도구를 저장소로 옮김: `scripts/shots/shot.mjs`, `scripts/shots/main.cjs`, 검토 기준 `docs/review-rubric.md`

## 처음 인계 때 깨져 있던 것 (고침)

- `npm run check`의 성장 곡선 테스트 `tests/balance.test.ts` "첫 목숨에는 첫 수호자를 못 이기고, 8분 안에는 이긴다"가 실패한다. 씨앗 3에서 봇이 3분부터 (x≈2010, y≈425, 지역 1)에서 멈춘 채 움직이지 않는다. 새로 판 보물 숲·비밀 신단 길(map.ts `branch`) 근처에 봇이 걸린 것으로 보인다. `botMove`가 새 곁길·상자를 피하거나 그곳을 들르도록 고치고, 필요하면 곁길 모양(폭·꺾임)을 손본다. 스모크는 이 테스트 뒤라 아직 돌지 않았다.

## 처음 인계 때 남은 단계 (모두 마침)

1. 위의 봇 멈춤 고치기, `xvfb-run -a npm run check` 통과
2. `src/main.ts` 화면
   - 고르기 카드 제대로: 합성(재료 둘 아이콘 → 클래스 문장, 각성 설명), 승천, 나중에, 단련(+2단계), 장비(등급 색·능력), 불씨. 유물 카드에 `up=2`면 "+2단계", 합성 힌트 "합성: A + B → 클래스 / ???"
   - 사건 처리: 합성·각성·승천 깃발과 소리, 장비 알림(등급 색, "바로 찼다" / "마을 보관함에"), 쇳조각·상자·불씨, 비밀 신단 시험 깃발, 벼락·불 터짐·기둥·운석·방패 소리
   - `refreshSlots`: 칸에 남은 유물(`run.slotted()`) + 클래스 표 + 불씨. `fallCard`에도 클래스
   - 영웅 창: HUD 유물 주머니 그림, B/Tab, 멈춤. 주인공 전신 그림 둘레에 신의 힘 문장·장비·체력·능력치, 옆에 유물 주머니(단계·합성 짝 배지)·합성까지·짝 효과, 누르면 아래 설명 띠 (12-17 '빌드' 글자 단추에서 바꿈)
   - 마을 시설 창: 마을에서 `run.facility()`가 가리키는 곳에 "<시설> 열기" 단추
     - 대장간: 강화(`plusItem`) / 벼리기(`craftItem`, 쇳조각 12) / 녹이기(`meltItem`)
     - 신들의 전당: 합성표·승천 기록, 수호신 모시기(`meta.patron`), 유물 도감(지금 제단 창의 도감 탭을 여기로)
     - 보관함: 찬 장비 셋, 가방(끼우기, 점수 비교), 능력치
     - 장비를 바꾼 뒤 `run.refreshBase()`와 `save()`
   - CSS는 `src/ui/theme.css`. 글꼴: 본문 Galmuri9 18px, 제목 Galmuri11 22·33px
3. `src/render/icons.ts`에 gear_*·class_* 등록
4. 마을 건물 그림: `scripts/art/town.py`(새로)로 대장간·전당·보관함 건물과 소품(px.py의 `Pic`, `tri` 팔레트 사용, relics2.py 참고)
5. `src/render/scene.ts`
   - 시설 그리기, 마을 꾸밈(모닥불·천막·통나무 위치가 옛 마을 기준이라 폭 720에 맞게 다시), 등불·연기로 아늑하게
   - 상자(닫힘·열림), 비밀 신단 표시, 강한 정예 굵은 금 테두리, `relicFound`에서 'shrine'도 청록
   - 클래스 겉모습(토르 날개 투구·붉은 망토, 오딘 모자·푸른 망토·까마귀, 아테나 깃털·방패, 포세이돈 관, 쌍둥이 월계관, 하데스 검은 뿔 투구, 헤파이스토스 앞치마, 로키 초록 뿔, 승천 금빛 후광)
   - 장비 겉모습: 무기 모양과 등급 색, 갑옷 색, 장신구 빛
   - 새 효과: 벼락, 불 터짐, 기둥, 운석, 방패 거품
6. 해상도: `scene.resize()`의 `Math.min(W,H)/200` → `/270`, 세로 `W/165` → `W/215`. `bossSpot`·`spawnRadius`가 화면 크기에 맞는지 확인
7. `npm run sim`, 숫자 다듬기(첫 합성이 지역 2~3쯤), `DESIGN.md` 5장 맞추기
8. 스크린숏 보고 엄격한 검토(아래), 고치기
9. 커밋·푸시, PR 240 본문에 "4차(63659da)"와 "빌드 재설계" 절 추가
10. 시험판 아티팩트 새 판으로 갱신(아래), 스크린숏을 `/mnt/project-files/mythic-relics-v5-shots/r25-빌드/` 같은 새 폴더에

## 정해 둔 기본안 (2026-12-17 현우 확인, 확정)

- 클래스·합성은 목숨마다 처음부터, 찾아낸 클래스(도감)·승천 기록·수호신·장비·쇳조각은 남는다
- 합성 조건 5단계 둘, 불씨가 있으면 4단계
- 합성은 원정 중에 바로 묻는다('나중에'를 고르면 다음 유물을 얻을 때 다시)
- 장비 바꿔 끼우기는 마을 보관함에서만, 빈 칸은 바로 찬다

## 검토 방식

- 기준표 `docs/review-rubric.md`: 참고작 6개 대비 12항목, 통과 = 모두 6 이상이고 평균 7 이상
- 스크린숏 여러 장(마을·각 지역·수호자·영웅 창·시설·휴대폰 390x844)을 찍어, 앞선 대화를 모르는 general-purpose 하위 에이전트에게 기준표와 그림을 주고 한국어 600단어 안으로 점수와 이유를 받는다. 지금까지 최고 6.75, 최근 6.58

## 스크린숏 방법

- 이 환경엔 크롬이 없어 Electron + playwright-core(둘 다 devDependencies)로 찍는다
- `npm run build && npx vite preview --port 4300 &`
- `xvfb-run -a -s "-screen 0 1600x1800x24" node scripts/shots/shot.mjs "http://localhost:4300/?fresh&world&at=1" 1280x720 out.png "<찍기 전에 실행할 JS>" 2500`
  - 휴대폰은 `DPR=2`와 `390x844`
  - 주소 매개변수: `fresh`(새 저장), `world`, `at=<지역 번호>`(0 = 마을), `autoplay`(봇)
  - 페이지 안의 `__game.run`, `__game.meta`, `__game.freeze`로 상황을 만든다(예: `r.addRelic('mjolnir', true)`, `r.level=5`, 무적 `setInterval(()=>{r.hero.hp=r.hero.max},40)`)
- `npm run build && node scripts/smoke.mjs`도 `test-results/smoke/`에 스크린숏을 남긴다

## 시험판 아티팩트 갱신

- 같은 링크 https://claude.ai/artifact/D3S1xNofdexhGKdsF6Qb7H (slug `61849182-ca30-42f3-b111-d6c3282efc5c`), 지금 판 `1797570898-c818`, 공개 범위 owner
- `npm run build && rm -rf .scratch/art && cp -r dist .scratch/art` (/tmp 경로는 거부됨)
- claude-artifacts의 `list_files`로 지금 올라간 파일을 보고, `publish_files`를 patch로: `index.html`과 새 `assets/index-*.js`(css가 바뀌었으면 css도), 옛 해시 파일은 `remove`에. 지금 올라간 것: `assets/index-fTWNOfSv.js`, `assets/index-CmYIwNxp.css`
- 그림 파일은 js에 묶이는지 dist를 보고 확인한다. 따로 나오면 그것도 올린다

## 그 밖

- GitHub 결제 잠김으로 PR 240의 CI는 늘 실패한다(코드 문제 아님). Pages도 안 돈다
- gh는 REST(`gh api`)만 된다
- 커밋 메시지·PR 본문은 한국어
