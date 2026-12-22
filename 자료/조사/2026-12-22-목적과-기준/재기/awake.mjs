// out/godfree · god60 → god-awake.*, out/still → still.*
import { readFileSync, writeFileSync } from 'node:fs'
import { R, cell, med, st, sum, table } from './values.mjs'
const at = (f) => new URL(f, import.meta.url)
const load = (k) => JSON.parse(readFileSync(at(`./out/${k}.json`)))
const GOD = { thor: '토르', odin: '오딘', loki: '로키', athena: '아테나', poseidon: '포세이돈', twins: '쌍둥이 신', hades: '하데스', hephaestus: '헤파이스토스', zeus: '제우스', hermes: '헤르메스', freyja: '프레이야', valkyrie: '발키리' }
const free = load('godfree').rows, tied = load('god60').rows
const pack = (rows, g) => {
  const of = (f) => rows.filter((r) => r.id === g && r.fused === f).sort((a, b) => a.seed - b.seed)
  const a = of(true), b = of(false), ka = med(a.map((x) => x.kills)), kb = med(b.map((x) => x.kills)), da = sum(a.map((x) => x.deaths)), db = sum(b.map((x) => x.deaths))
  const o = { '합친 쪽 잡은 수': st(a.map((x) => x.kills)), '합치지 않은 쪽 잡은 수': st(b.map((x) => x.kills)), 배율: R(ka / kb, 2), '합친 쪽 쓰러진 수(합)': da, '합치지 않은 쪽 쓰러진 수(합)': db, '1.3배 이상': ka / kb >= 1.3, '합치지 않은 쪽이 쓰러졌고 합친 쪽은 그 절반 이하': db > 0 && da <= db / 2 }
  o.들어맞음 = o['1.3배 이상'] || o['합치지 않은 쪽이 쓰러졌고 합친 쪽은 그 절반 이하']
  if (a[0].awakeT) {
    o['끝났을 때의 각성 단계'] = a.map((x) => x.awake)
    for (const n of [2, 3]) o[`처음 ${n}단계가 된 때(초)`] = st(a.map((x) => x.awakeT[n] ?? null))
    const t = [1, 2, 3].map((n) => sum(a.map((x) => x.awakeFor[n] ?? 0)))
    o['단계마다 있던 시간의 몫(%)'] = t.map((x) => R((x / sum(t)) * 100))
  }
  return o
}
const F = Object.fromEntries(Object.entries(GOD).map(([g, n]) => [n, pack(free, g)])), T = Object.fromEntries(Object.entries(GOD).map(([g, n]) => [n, pack(tied, g)]))
const names = Object.values(GOD), count = (o) => names.filter((n) => o[n].들어맞음)
const range = (o) => { const x = names.map((n) => [n, o[n]['합친 쪽 잡은 수'].중앙값]).sort((a, b) => b[1] - a[1]); return { 많이: x[0], 적게: x.at(-1), 배: R(x[0][1] / x.at(-1)[1], 2) } }
const same = free.filter((x) => !x.fused).filter((x) => { const y = tied.find((q) => q.id === x.id && !q.fused && q.seed === x.seed); return y.kills === x.kills && y.deaths === x.deaths }).length
const god = { 조건: '규칙 34698a8, 1/60초, 6지역 3분, 씨앗 1~8, god60 과 같은 판에서 각성만 풂', 검사: { '합치지 않은 쪽이 god60 과 같은 판': `${same}/${free.filter((x) => !x.fused).length}` }, '각성을 푼 것': F, '묶은 것(god60)': T, '들어맞는 신': { '푼 것': count(F), '묶은 것': count(T) }, '가장 많이 잡은 신과 가장 적게 잡은 신': { '푼 것': range(F), '묶은 것': range(T) } }
writeFileSync(at('./god-awake.json'), JSON.stringify(god, null, 1) + '\n')
const why = (x) => [x['1.3배 이상'] && '배율', x['합치지 않은 쪽이 쓰러졌고 합친 쪽은 그 절반 이하'] && '쓰러짐'].filter(Boolean).join(' · ') || '-'
const rg = (k) => { const r = god['가장 많이 잡은 신과 가장 적게 잡은 신'][k]; return `${r.많이[0]} ${r.많이[1]}, ${r.적게[0]} ${r.적게[1]}, ${r.배}배` }
writeFileSync(at('./god-awake.md'), `# 각성을 푼 신 견줌

규칙 34698a8 · 1/60초 · 6지역 3분 · 씨앗 1~8. \`god60\`(step60.md의 「카」)과 같은 판에서 각성만 풀었다: 합친 순간부터 120마리에 2단계, 360마리에 3단계. 두 유물 5단계, 레벨 15, 힘 · 체력 20 · 민첩 15, 별 5, 수호자 없음, 새로 생긴 두 칸은 비워 둠. 좋다 · 나쁘다는 적지 않는다.

- 쓰러지면 같은 것을 쥐고 다시 일어나면서 신을 새로 합치므로 각성도 1단계부터 다시 센다(게임도 새 목숨에서는 처치를 처음부터 센다). 그래서 자주 쓰러진 신은 끝날 때의 단계가 낮다.
- 합치지 않은 쪽은 각성이 없어 두 판이 같아야 한다. 같은 판 ${god.검사['합치지 않은 쪽이 god60 과 같은 판']}(유물도 신도 없는 여덟 판 포함).
- 「들어맞음」: 배율이 1.3 이상이거나(배율), 합치지 않은 쪽이 한 번이라도 쓰러졌고 합친 쪽은 그 절반 이하(쓰러짐). 배율은 가운데 값끼리 나누고 반올림하기 전의 값으로 견줬다. 쓰러진 수는 여덟 판의 합이다. 푼 것에서 배율이 1.3에 바짝 붙은 셋(반올림 전 토르 1.301 · 포세이돈 1.304 · 헤르메스 1.298)은 모두 쓰러짐으로도 들어맞아, 1.3을 조금 옮겨도 여덟이라는 수는 그대로다.

${table(['신', '합친 쪽(풂)', '합친 쪽(묶음)', '합치지 않은 쪽', '배율(풂)', '배율(묶음)', '쓰러짐: 풂 / 묶음 / 합치지 않음', '들어맞음(풂)', '들어맞음(묶음)'], names.map((g) => [g, cell(F[g]['합친 쪽 잡은 수']), cell(T[g]['합친 쪽 잡은 수']), cell(F[g]['합치지 않은 쪽 잡은 수']), F[g].배율, T[g].배율, `${F[g]['합친 쪽 쓰러진 수(합)']} / ${T[g]['합친 쪽 쓰러진 수(합)']} / ${F[g]['합치지 않은 쪽 쓰러진 수(합)']}`, why(F[g]), why(T[g])]))}
들어맞는 신: 푼 것 **${count(F).length}** (${count(F).join(' · ')}), 묶은 것 **${count(T).length}** (${count(T).join(' · ')}).

합친 쪽에서 가장 많이 잡은 신과 가장 적게 잡은 신(가운데 값): 푼 것 ${rg('푼 것')}. 묶은 것 ${rg('묶은 것')}.

## 각성 (푼 것)

${table(['신', '끝났을 때의 단계(씨앗 1~8)', '처음 2단계가 된 때(초)', '처음 3단계가 된 때(초)', '1 · 2 · 3단계로 있던 시간의 몫'], names.map((g) => [g, F[g]['끝났을 때의 각성 단계'].join(' '), cell(F[g]['처음 2단계가 된 때(초)']), cell(F[g]['처음 3단계가 된 때(초)']), F[g]['단계마다 있던 시간의 몫(%)'].map((x) => x + '%').join(' · ')]))}`)

// ----- 가만히 서 있는 봇 -----
const S = load('still'), s24 = load('s24a').filter((p) => p.bot === '보통')
const REG = [1, 4, 7]
const of = (w, r, off) => S.filter((x) => x.where === w && x.region === r && x.off === off && x.end !== '닿지 못함').sort((a, b) => a.seed - b.seed)
const same2 = REG.flatMap((r) => of('수호자', r, false).map((x) => { const f = s24.find((p) => p.seed === x.seed).fights.find((q) => q.life === 1 && q.r === r); return Math.abs(f.t0 - x.fight) < 0.02 && Math.abs(f.dt - x.dt) < 0.02 && f.end === x.end }))
const ends = (a) => ['이김', '쓰러짐', '90초 넘음', '버팀'].map((k) => [k, a.filter((x) => x.end === k).length]).filter((x) => x[1]).map(([k, v]) => `${k} ${v}`).join(' · ')
const out = { 조건: '규칙 34698a8, 1/60초, 1280×720 거리 조건, 「보통」 봇의 첫 목숨, 씨앗 1~8 가운데 그 지역에 닿은 것', 검사: { '봇 그대로의 싸움이 s24a 와 같은 것': `${same2.filter(Boolean).length}/${same2.length}` }, 길: {}, 수호자: {} }
for (const r of REG) {
  const a = of('길', r, true), b = of('길', r, false), c = of('수호자', r, true), d = of('수호자', r, false)
  out.길[`${r}지역`] = { '멈춘 것': { 잰판: a.length, 끝: ends(a), '가장 낮은 체력(%)': st(a.map((x) => x.low)), '잡은 수': st(a.map((x) => x.kills)), 판마다: a }, '봇 그대로의 같은 60초(수호자 싸움과 다음 지역이 섞임)': { 끝: ends(b), 판마다: b } }
  const win = (x) => x.filter((q) => q.end === '이김')
  out.수호자[`${r}지역`] = Object.fromEntries([['멈춘 것', c], ['봇 그대로', d]].map(([k, x]) => [k, { 잰판: x.length, 끝: ends(x), '이긴 싸움의 시간(초)': st(win(x).map((q) => q.dt)), '쓰러진 싸움의 시간(초)': st(x.filter((q) => q.end === '쓰러짐').map((q) => q.dt)), '이겼을 때 남은 체력(%)': st(win(x).map((q) => q.hp)), '가장 낮은 체력(%)': st(x.map((q) => q.low)), 판마다: x }]))
}
writeFileSync(at('./still.json'), JSON.stringify(out, null, 1) + '\n')
const res = (x) => `${x.end} ${R(x.dt)}초` + (x.end === '이김' ? ` · 남은 체력 ${R(x.hp)}%` : x.end === '90초 넘음' ? ` · 수호자 ${x.bossHp}%` : ` · ${x.last}`)
writeFileSync(at('./still.md'), `# 가만히 서 있는 봇

규칙 34698a8 · 1/60초 · 1280×720 화면의 거리 조건. 「보통」 봇의 첫 목숨을 그대로 따라가다가 정한 자리에서부터 방향 입력만 0으로 두었다. 고르기와 저절로 나가는 공격 · 유물 · 신의 기술은 그대로다. 맞아서 밀려나는 것과 수호자에게 밀리는 것도 게임 그대로라, 선 자리가 조금씩 옮겨 간다. 씨앗 1~8 가운데 첫 목숨에 그 지역에 닿은 것만 쟀다(3 · 4 · 7번은 3지역에 닿기 전에 첫 목숨이 끝났다). 좋다 · 나쁘다는 적지 않는다.

- 검사: 봇 그대로의 싸움이 \`s24a\`의 같은 싸움과 시작한 때 · 길이 · 끝이 같은 것 ${out.검사['봇 그대로의 싸움이 s24a 와 같은 것']}.

## 가. 길에서 60초

입구 성소와 수호자 터 사이의 길을 걸음 수로 반 나눈 곳을 처음 지난 때 멈췄다. 가장 낮은 체력과 잡은 수는 멈춘 뒤부터 센다. 쓰러지면 거기서 끝내고 잡은 수도 그때까지다.

${table(['지역', '잰 판', '끝', '가장 낮은 체력(%)', '잡은 수'], REG.map((r) => { const x = out.길[`${r}지역`]['멈춘 것']; return [r, x.잰판, x.끝, cell(x['가장 낮은 체력(%)']), cell(x['잡은 수'])] }))}
${table(['지역', '씨앗', '끝', '멈출 때 체력(%)', '가장 낮은 체력(%)', '잡은 수', '레벨 · 완성한 신'], REG.flatMap((r) => of('길', r, true).map((x) => [r, x.seed, x.end === '쓰러짐' ? `쓰러짐 ${R(x.dt)}초 · ${x.last}` : x.end, R(x.stopHp), R(x.low), x.kills, `${x.level} · ${x.gods}`])))}
## 나. 수호자와 싸울 때

싸움이 시작된 뒤 봇이 수호자의 몸에 붙었을 때(중심 사이 24 안: 게임이 23까지 밀어낸다) 멈췄다. 시간은 두 쪽 모두 싸움이 시작된 때부터 재고, 90초도 그때부터다. 멈추기까지는 0.8~1.4초 걸렸다. 4 · 7지역은 싸움이 2~7초라 서 있던 시간이 짧다. 이기면 체력이 차므로 남은 체력은 이기기 바로 앞 걸음의 값이다.

${table(['지역', '잰 판', '멈춘 것', '봇 그대로', '이긴 싸움의 시간: 멈춘 것', '봇 그대로', '남은 체력(이긴 것): 멈춘 것', '봇 그대로'], REG.map((r) => { const a = out.수호자[`${r}지역`]['멈춘 것'], b = out.수호자[`${r}지역`]['봇 그대로']; return [r, a.잰판, a.끝, b.끝, cell(a['이긴 싸움의 시간(초)']), cell(b['이긴 싸움의 시간(초)']), cell(a['이겼을 때 남은 체력(%)']), cell(b['이겼을 때 남은 체력(%)'])] }))}
${table(['지역', '씨앗', '싸움 시작 때 레벨 · 신', '멈춘 것', '봇 그대로'], REG.flatMap((r) => of('수호자', r, true).map((x) => [r, x.seed, `${x.level} · ${x.gods}`, res(x), res(S.find((q) => q.where === '수호자' && q.region === r && q.seed === x.seed && !q.off))])))}
1지역의 씨앗 7은 체력 10%로 싸움을 시작해 두 쪽 모두 쓰러졌다.

## 정의에서 정한 것

- 「가운데쯤」은 길의 걸음 수로 정했다. 7지역까지 간 판이 다섯뿐이라 4 · 7지역은 작은 차이를 읽지 않는다.
- 「닿는 거리」는 봇이 수호자에게 붙은 때로 잡았다. 봇이 수호자에게 다가가는 버릇이 있어 모든 판에서 이기기 전에 그 거리에 들었다.
- 길에서 봇 그대로의 같은 60초는 수호자 싸움과 다음 지역이 섞여 견줄 수 없다. 원자료로 \`still.json\`에만 두었다.
`)
console.log(readFileSync(at('./god-awake.md'), 'utf8') + '\n\n' + readFileSync(at('./still.md'), 'utf8'))
