// out/s24a · s24b · s24c 를 모아 seeds24.json 과 seeds24.md 를 쓴다
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { R, REG, cell, med, part, pc, st, sum, table, values } from './values.mjs'
const at = (f) => new URL(f, import.meta.url)
const load = (k) => JSON.parse(readFileSync(at(`./out/${k}.json`)))
const all = ['s24a', 's24b', 's24c'].flatMap(load), S60 = [...load('s60a'), ...load('s60b')]
const BOTS = ['보통', '처음', '거리', '곁길', '처음·거리']
const of = (b) => all.filter((p) => p.bot === b).sort((x, y) => x.seed - y.seed)
const REPS = 4000
const rng = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

/** 그 지역을 처음 지난 통과. 터에 닿기 전에 30분이 끝난 것은 뺀다 */
const firstPass = (p, r) => { const x = p.passes.find((q) => q.r === r); return x && (x.toLair !== null || x.died) ? x : null }
function more(ps) {
  const o = {}
  o['첫 목숨이 끝나기 전에 합친 판'] = part(ps.filter((p) => p.lives[0].gods.length > 0).length, ps.length)
  const road = (n, k) => { for (const r of REG) { const x = ps.map((p) => firstPass(p, r)).filter(Boolean); o[`길의 위험 ${r}지역 · ${n}(최대 체력의 %)`] = st(x.map((q) => q[k] * 100)); o[`길의 위험 ${r}지역 · ${n} 절반 아래`] = part(x.filter((q) => q[k] < 0.5).length, x.length, { '길에서 쓰러짐': x.filter((q) => q.died).length }) } }
  road('가장 낮은 체력', 'low')
  road('성소를 나선 뒤 가장 낮은 체력', 'lowOut')
  return o
}
const calc = (ps) => { const o = { ...values(ps), ...more(ps) }; delete o['수호자와 싸운 시간 가운데']; delete o['수호자가 아닌 적에게 쓰러진 것']; for (const k of Object.keys(o)) if (k.startsWith('덧:')) delete o[k]; return o }
const num = (v) => ('몫(%)' in v ? v['몫(%)'] : '중앙값' in v ? v.중앙값 : v.수)
const width = (a) => { a = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return a.length < REPS * 0.5 ? null : [a[Math.floor(a.length * 0.025)], a[Math.ceil(a.length * 0.975) - 1]] }
function boot(ps, seed) {
  const rand = rng(seed), got = {}
  for (let i = 0; i < REPS; i++) { const o = calc(ps.map(() => ps[Math.floor(rand() * ps.length)])); for (const [k, v] of Object.entries(o)) (got[k] ??= []).push(num(v)) }
  return Object.fromEntries(Object.entries(got).map(([k, a]) => [k, width(a)]))
}
const V = {}
for (const b of BOTS) { const ps = of(b); const v24 = calc(ps), v8 = calc(ps.filter((p) => p.seed <= 8)), w = boot(ps, 20261222); V[b] = Object.fromEntries(Object.keys(v24).map((k) => [k, { 스물넷: v24[k], '95% 폭': w[k], '여덟(씨앗 1~8)': v8[k] }])) }

// 고르는 법만 다른 두 짝
const gap = (a, b, get) => {
  const A = of(a), B = of(b), d = A.map((p, i) => get(p) - get(B[i])), rand = rng(11), as = []
  for (let i = 0; i < REPS; i++) as.push(sum(d.map(() => d[Math.floor(rand() * d.length)])) / d.length)
  return { 짝: `${a} - ${b}`, [a]: R(sum(A.map(get)) / A.length, 2), [b]: R(sum(B.map(get)) / B.length, 2), '차이의 평균': R(sum(d) / d.length, 2), '95% 폭': width(as).map((x) => R(x, 2)) }
}
const rate = (p) => (p.downs.length / (p.endT ?? 1800)) * 600
const keep = [['보통', '거리'], ['처음', '처음·거리']].flatMap(([a, b]) => [{ 무엇: '쓰러진 횟수(30분)', ...gap(a, b, (p) => p.downs.length) }, { 무엇: '쓰러진 횟수(세계 끝에 닿기 전 10분에)', ...gap(a, b, rate) }])
const pairs = [['보통', '처음'], ['거리', '처음·거리']].map(([a, b]) => {
  const d = of(a).map((p, i) => p.more.best10 - of(b)[i].more.best10)
  const rand = rng(7), ms = [], as = []
  for (let i = 0; i < REPS; i++) { const x = d.map(() => d[Math.floor(rand() * d.length)]); ms.push(med(x)); as.push(sum(x) / x.length) }
  return { 짝: `${a} - ${b}`, '10분에 이긴 수호자': { [a]: st(of(a).map((p) => p.more.best10)), [b]: st(of(b).map((p) => p.more.best10)) }, 씨앗마다: d, '차이의 가운데 값': med(d), '가운데 값의 95% 폭': width(ms), '차이의 평균': R(sum(d) / d.length, 2), '평균의 95% 폭': width(as).map((x) => R(x, 2)), 많음: d.filter((x) => x > 0).length, 같음: d.filter((x) => x === 0).length, 적음: d.filter((x) => x < 0).length, '여덟 씨앗만의 평균': R(sum(d.slice(0, 8)) / 8, 2) }
})
const checks = {}
checks['step60 의 판(씨앗 1~8)과 분마다 같은 판'] = S60.filter((q) => JSON.stringify(q.prints) === JSON.stringify(all.find((p) => p.bot === q.bot && p.seed === q.seed).prints)).length + '/' + S60.length
if (existsSync(at('./out/check24.json'))) { const c = load('check24'); checks['감싸지 않은 규칙과 분마다 같은 판(보통, 씨앗 9~24)'] = c.filter((x) => JSON.stringify(x.prints) === JSON.stringify(all.find((p) => p.bot === '보통' && p.seed === x.seed).prints)).length + '/' + c.length }
writeFileSync(at('./seeds24.json'), JSON.stringify({ 조건: '게임 규칙은 34698a8, 1/60초, 씨앗 1~24, 30분, 1280×720 화면의 거리 조건', 폭: `판을 단위로 ${REPS}번 다시 뽑은 값의 2.5~97.5%`, 검사: checks, 값: V, '10분에 이긴 수호자의 짝 차이': pairs, '거리를 지키면 덜 쓰러지는가': keep }, null, 1) + '\n')

const w = (x) => (x ? ` [${x[0]}~${x[1]}]` : '')
const f = (name, v) => ('몫(%)' in v ? pc(v) + (v['뺀 수'] ? ` · 뺌 ${v['뺀 수']}` : '') : name.includes('이긴 싸움의 길이') ? `${cell(v).replace(/ · .*판$/, '')} · ${v.이김}/${v.짐}` : name.startsWith('가운데 값이') ? `${v.수}${v.수 ? ` (${v.지역.join(' · ')})` : ''}` : cell(v).replace(/판$/, name.includes('길의 위험') ? '' : '판'))
const short = (name, v) => ('몫(%)' in v || name.startsWith('가운데 값이') ? f(name, v) : v.중앙값 === null ? '없음' : `${v.중앙값}` + (name.includes('이긴 싸움의 길이') ? ` · ${v.이김}/${v.짐}` : v['잰 수'] < v.값.length ? ` · ${v['잰 수']}/${v.값.length}판` : ''))
const names = Object.keys(V.보통).filter((k) => !k.startsWith('길의 위험') && !k.startsWith('첫 목숨이'))
const roadT = (n) => table(['지역', ...BOTS], REG.map((r) => [r, ...BOTS.map((b) => { const a = V[b][`길의 위험 ${r}지역 · ${n}(최대 체력의 %)`], c = V[b][`길의 위험 ${r}지역 · ${n} 절반 아래`]; return a.스물넷.중앙값 === null ? '없음' : `${a.스물넷.중앙값}%${w(a['95% 폭'])} · ${pc(c.스물넷)}${w(c['95% 폭'])}` + (c.스물넷['길에서 쓰러짐'] ? ` · 길에서 쓰러짐 ${c.스물넷['길에서 쓰러짐']}` : '') })]))
const md = `# 씨앗 스물넷으로 다시 낸 값

게임 규칙(34698a8) · 걸음 1/60초 · 30분 · 1280×720 화면의 거리 조건은 step60과 같고, 씨앗만 1~8에서 1~24로 늘렸다. 봇은 다섯 모두 스물넷이다. 좋다 · 나쁘다는 적지 않는다. 자세한 값은 \`seeds24.json\`, 원자료는 \`out/s24a.json\` · \`s24b.json\` · \`s24c.json\`(씨앗 1~8 · 9~16 · 17~24). 다시 돌리려면 \`node run.mjs s24a s24b s24c check24 seeds24\`.

- 대괄호는 표본 때문에 흔들리는 폭(95%)이다. 목숨과 쓰러짐은 한 판 안에서 서로 얽혀 있으므로, 판 스물넷을 단위로 ${REPS}번 다시 뽑아 냈다. 가운데 값의 폭도 같은 방법이다.
- 폭이 0%~0%이거나 100%~100%인 것은 스물네 판에 한 번도 없었거나 늘 있었다는 뜻이지, 흔들리지 않는다는 뜻이 아니다. 잰 판이 몇 안 되는 칸(뒤쪽 지역 등)은 다시 뽑아도 폭이 좁게 나올 수 있으니 수를 함께 본다.
- 몫의 괄호는 수다. 셈의 정의는 \`step60.md\`의 「어떻게 셌나」와 같다.
- 검사: ${Object.entries(checks).map(([k, v]) => `${k} ${v}`).join(', ')}.

## 1. 다섯 봇 (가운데 값이나 몫, 95% 폭)

${table(['', ...BOTS], names.map((k) => [k, ...BOTS.map((b) => short(k, V[b][k].스물넷) + w(V[b][k]['95% 폭']))]))}
## 2. 첫 목숨 · 고르는 법만 다른 두 짝

${table(['', ...BOTS], [['첫 목숨이 끝나기 전에 합친 판', ...BOTS.map((b) => pc(V[b]['첫 목숨이 끝나기 전에 합친 판'].스물넷) + w(V[b]['첫 목숨이 끝나기 전에 합친 판']['95% 폭']))]])}
10분에 이긴 수호자의 수를 같은 씨앗끼리 뺀 것:

${table(['짝', '차이의 가운데 값', '차이의 평균', '앞이 많음 · 같음 · 적음', '여덟 씨앗만의 평균'], pairs.map((p) => [p.짝, `${p['차이의 가운데 값']}${w(p['가운데 값의 95% 폭'])}`, `${p['차이의 평균']}${w(p['평균의 95% 폭'])}`, `${p.많음} · ${p.같음} · ${p.적음}`, p['여덟 씨앗만의 평균']]))}
10분에 이긴 수호자: ${pairs.flatMap((p) => Object.entries(p['10분에 이긴 수호자']).map(([b, s]) => `${b} ${cell(s)}`)).join(', ')}.

거리를 지키는 것만 다른 두 짝이 쓰러진 횟수를 같은 씨앗끼리 견준 것(평균):

${table(['무엇', '짝', '앞', '뒤', '차이의 평균', '95% 폭'], keep.map((k) => { const [a, b] = k.짝.split(' - '); return [k.무엇, k.짝, k[a], k[b], k['차이의 평균'], k['95% 폭'].join('~')] }))}
step60.md 4번의 「거리를 지켜도 덜 쓰러지지 않는다」는 여덟 판에서 읽은 것이라 고친다: 잘 고르는 봇(보통 → 거리)은 거리를 지키면 덜 쓰러지고, 무작위로 고르는 봇(처음 → 처음·거리)에서는 차이가 보이지 않는다.

## 3. 길의 위험

지역마다 입구 성소를 지난 때부터 수호자의 터에 들어설 때까지 체력이 가장 낮아진 정도(최대 체력의 %)다. 판마다 그 지역을 처음 지난 것만 셌고, 길에서 쓰러진 것은 0으로 쳤다. 터에 닿기 전에 30분이 끝난 것은 뺐다. 「곁길」은 이 사이에 곁길을 들르는 것도 들어 있다. 칸은 가운데 값 · 한 번이라도 절반 아래로 내려간 통과의 몫(수)이다.

${roadT('가장 낮은 체력')}
앞 지역의 수호자와 싸우다 깎인 채로 입구 성소에 들어오면 그 체력이 가장 낮은 값이 된다. 그것을 가르려고, 성소의 회복 둘레를 벗어난 뒤만 센 것:

${roadT('성소를 나선 뒤 가장 낮은 체력')}
## 4. 여덟 판의 값이 스물네 판의 폭 밖에 있는 칸

표본이 늘어 값이 옮겨 간 칸이다. 합격선을 넘고 못 넘음은 이 표가 아니라 1번 표의 폭이 합격선을 걸치는지로 본다.

${table(['봇', '칸', '여덟', '스물넷', '95% 폭'], BOTS.flatMap((b) => names.filter((k) => { const x = V[b][k], v = num(x['여덟(씨앗 1~8)']); return v !== null && x['95% 폭'] && (v < x['95% 폭'][0] || v > x['95% 폭'][1]) }).map((k) => { const x = V[b][k]; return [b, k, short(k, x['여덟(씨앗 1~8)']), short(k, x.스물넷), x['95% 폭'].join('~')] })))}
「처음 진 수호자를 세 번 안에 이긴 몫」은 결과를 모르는 것을 뺀 값이다. 뺀 것을 모두 못 이겼다고 칠 때와 모두 이겼다고 칠 때: ${BOTS.map((b) => { const x = V[b]['처음 진 수호자를 세 번 안에 이긴 몫'].스물넷, n = x.모두 + x['뺀 수']; return `${b} ${R((x.수 / n) * 100)}~${R(((x.수 + x['뺀 수']) / n) * 100)}%` }).join(', ')}.

## 5. 봇마다 여덟 판의 값과 나란히

${BOTS.map((b) => `**${b}**\n\n${table(['', '여덟(씨앗 1~8)', '스물넷', '95% 폭'], names.map((k) => { const x = V[b][k]; return [k, f(k, x['여덟(씨앗 1~8)']), f(k, x.스물넷), x['95% 폭'] ? x['95% 폭'].join('~') : '낼 수 없음'] }))}`).join('\n')}`
writeFileSync(at('./seeds24.md'), md)
console.log(md)
