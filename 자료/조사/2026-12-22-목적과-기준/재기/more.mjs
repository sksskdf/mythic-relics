// out/more1.json · more2.json 을 모아 more.json 과 more.md 를 쓴다 (report.md · result.json 은 건드리지 않는다)
import { readFileSync, writeFileSync } from 'node:fs'
const at = (f) => new URL(f, import.meta.url)
const load = (k) => JSON.parse(readFileSync(at(`./out/${k}.json`)))
const list = (x) => (Array.isArray(x) ? x : x.plays ?? Object.values(x)[0])
const all = [...list(load('more1')), ...list(load('more2'))]
const BOTS = ['보통', '처음', '거리', '곁길']
const of = (b) => all.filter((p) => p.bot === b).sort((a, c) => a.seed - c.seed)
const R = (x, n = 1) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10 ** n) / 10 ** n)
const med = (a) => { a = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null }
const st = (a, n = 1) => { const b = a.filter((x) => x !== null && x !== undefined); return { 값: a.map((x) => R(x, n)), '잰 수': b.length, 중앙값: R(med(b), n), 최소: b.length ? R(Math.min(...b), n) : null, 최대: b.length ? R(Math.max(...b), n) : null } }
const cell = (s) => (s['잰 수'] ? `${s.중앙값} (${s.최소}~${s.최대})` + (s['잰 수'] < s.값.length ? ` · ${s['잰 수']}/${s.값.length}판` : '') : '없음')
const sum = (a) => a.reduce((x, y) => x + y, 0)
const pct = (a, b) => (b ? R((a / b) * 100) : null)
const table = (h, rows) => `| ${h.join(' | ')} |\n|${h.map(() => ' --- ').join('|')}|\n${rows.map((r) => `| ${r.map((c) => c ?? '없음').join(' | ')} |`).join('\n')}\n`
const REG = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const horizon = (p) => p.endT ?? p.minutes * 60
const WHY = ['수호자의 몸에 닿음', '수호자의 예고 공격', '수호자의 탄', '수호자가 아닌 적']
const why = (s) => (s.startsWith('닿음:boss') ? WHY[0] : s.startsWith('예고') ? WHY[1] : s === '탄:수호자' ? WHY[2] : WHY[3])
const share = (keys) => { const o = Object.fromEntries(WHY.map((k) => [k, 0])); for (const k of keys) o[k]++; return Object.fromEntries(WHY.map((k) => [k, { 번: o[k], 몫: pct(o[k], keys.length) }])) }

const out = { 조건: '게임 규칙은 34698a8 (앞 보고서와 같은 작업 폴더), 씨앗 1~8, 30분, 1280×720 화면의 거리 조건' }
for (const b of BOTS) {
  const ps = of(b)
  const o = (out[b] = {})
  o['이긴 수호자(30분)'] = st(ps.map((p) => p.best), 0)
  o['이긴 수호자(10분)'] = st(ps.map((p) => p.more.best10), 0)
  o['영구 전투력(10분, 배)'] = st(ps.map((p) => p.powers[10].x))
  o['영구 전투력(30분, 배)'] = st(ps.map((p) => p.powers.at(-1).x))
  o['세계 끝에 닿은 때(초)'] = st(ps.map((p) => p.endT), 0)
  o['첫 합성(초)'] = st(ps.map((p) => p.first['합성'] ?? null))
  o['10분 안에 합친 판'] = ps.filter((p) => (p.first['합성'] ?? 1e9) <= 600).length
  o['처음 10분의 고르기 창'] = st(ps.map((p) => p.windows.filter((w) => w.t < 600).length), 0)
  const dead = ps.flatMap((p) => p.lives.filter((l) => l.dead))
  o['끝난 목숨에서 완성한 신'] = Object.fromEntries([['0', (n) => n === 0], ['1', (n) => n === 1], ['2개 이상', (n) => n >= 2]].map(([k, f]) => { const n = dead.filter((l) => f(l.gods.length)).length; return [k, { 목숨: n, 몫: pct(n, dead.length) }] }))
  const lv = ps.flatMap((p) => p.lives)
  o['모든 목숨에서 완성한 신(끊긴 것도 넣음)'] = Object.fromEntries([['0', (n) => n === 0], ['1', (n) => n === 1], ['2개 이상', (n) => n >= 2]].map(([k, f]) => { const n = lv.filter((l) => f(l.gods.length)).length; return [k, { 목숨: n, 몫: pct(n, lv.length) }] }))
  const downs = ps.flatMap((p) => p.downs)
  o['쓰러진 횟수(30분)'] = st(ps.map((p) => p.downs.length), 0)
  o['쓰러진 횟수(움직인 시간 10분에)'] = st(ps.map((p) => (p.downs.length / horizon(p)) * 600))
  o['쓰러진 까닭(마지막 피해)'] = share(downs.map((d) => why(d.last)))
  o['쓰러진 까닭(체력 절반 뒤로 가장 큰 피해)'] = share(downs.map((d) => why(d.most)))
  const T = ps.map((p) => p.more.touch)
  const bt = {}
  for (const p of ps) for (const [k, v] of Object.entries(p.more.bossTaken)) bt[why(k)] = (bt[why(k)] ?? 0) + v
  o['수호자와 싸울 때'] = { '싸운 시간(초, 여덟 판 합)': R(sum(T.map((t) => t.fight)), 0), '붙어 선 시간의 몫(%)': pct(sum(T.map((t) => t.near)), sum(T.map((t) => t.fight))), '닿은 피해를 받은 시간(초, 합)': R(sum(T.map((t) => t.hits + t.dashHits)) / 30), '그 가운데 돌진에 받힌 시간(초, 합)': R(sum(T.map((t) => t.dashHits)) / 30), '받은 피해의 몫(%)': Object.fromEntries(WHY.map((k) => [k, pct(bt[k] ?? 0, sum(Object.values(bt)))])) }
  o['지역마다 이긴 싸움의 길이(초)'] = Object.fromEntries(REG.map((r) => [r, st(ps.flatMap((p) => p.fights.filter((f) => f.r === r && f.end === '이김').map((f) => f.dt)))]))
  o['지역마다 쓰러진 싸움의 수'] = Object.fromEntries(REG.map((r) => [r, ps.flatMap((p) => p.fights.filter((f) => f.r === r && f.end === '쓰러짐')).length]))
  o['지역마다 쓰러진 횟수'] = Object.fromEntries(REG.map((r) => [r, downs.filter((d) => d.region === r).length]))
  o['시작한 지역으로 나눈 목숨'] = Object.fromEntries([['6지역까지', (l) => l.start < 7], ['7지역부터', (l) => l.start >= 7]].map(([k, f]) => { const x = ps.flatMap((p) => p.lives.filter(f).map((l) => p.downs.find((d) => d.life === l.life))); return [k, { 목숨: x.length, '수호자에게 쓰러짐': x.filter((d) => d && why(d.last) !== WHY[3]).length, '수호자가 아닌 적에게 쓰러짐': x.filter((d) => d && why(d.last) === WHY[3]).length }] }))
  // 3 쓰러진 뒤
  const backs = ps.flatMap((p) => p.more.backs.map((x) => ({ ...x, won: p.won[x.region] && p.downs.find((d) => d.t === x.t)?.boss && p.won[x.region].t > x.t ? p.won[x.region].t - x.t : null, boss: p.downs.find((d) => d.t === x.t)?.boss })))
  const cut = (k) => { const done = backs.filter((x) => x[k] !== null); const no = backs.filter((x) => x[k] === null); return { '되돌아온 목숨': done.length, '되돌아오기 전에 또 쓰러진 목숨': no.filter((x) => x.end === '쓰러짐').length, '되돌아오기 전에 30분이나 세계 끝에 끊긴 목숨': no.filter((x) => x.end !== '쓰러짐').length, '걸린 시간(초, 되돌아온 목숨만)': st(done.map((x) => x[k])) } }
  o['쓰러진 뒤'] = {
    '쓰러짐': backs.length,
    '다시 적을 맞힐 때까지(초, 쓰러져 있는 3.4초 포함)': st(backs.map((x) => x.hit)),
    '일어난 직후 센 정도(쓰러지기 직전의 %)': st(backs.map((x) => (x.start || null) && x.start * 100), 0),
    '센 정도가 절반으로': cut('half'), '센 정도가 그대로': cut('full'), '유물 단계의 합이 그대로': cut('build'),
    '쓰러진 지역으로 나눈 센 정도': Object.fromEntries([['1~3', 1, 3], ['4~6', 4, 6], ['7~10', 7, 10]].map(([k, a, z]) => { const x = backs.filter((y) => y.region >= a && y.region <= z); return [k, { 쓰러짐: x.length, '되돌아온 목숨': x.filter((y) => y.full !== null).length, '걸린 시간(초)': st(x.filter((y) => y.full !== null).map((y) => y.full)) }] })),
    '나를 쓰러뜨린 수호자를 이길 때까지(초, 사이에 또 쓰러진 것도 넣음)': { '이긴 것': backs.filter((x) => x.won !== null).length, '30분 안에 못 이긴 것': backs.filter((x) => x.boss && x.won === null).length, 시간: st(backs.filter((x) => x.won !== null).map((x) => x.won), 0) },
  }
  // 4 마을
  o['마을에서만 되는 일이 처음 쓸모 있는 때(초)'] = Object.fromEntries(['강화', '벼리기', '갈아 끼우기', '수호신 바꾸기'].map((k) => [k, { ...st(ps.map((p) => p.more.town[k]?.t ?? null), 0), 목숨: ps.map((p) => p.more.town[k]?.life ?? null), 지역: ps.map((p) => p.more.town[k]?.region ?? null) }]))
  o['첫 목숨 뒤로 마을에서 시작한 목숨'] = ps.flatMap((p) => p.lives.slice(1)).filter((l) => l.start === 0).length
  if (b === '곁길') {
    const s = ps.flatMap((p) => p.more.sides)
    o['곁길에 들른 것'] = Object.fromEntries(['숨은 유적', '보물 숲', '비밀 신단'].map((k) => [k, { 마침: s.filter((x) => x.kind === k && x.end === '마침').length, '90초 넘어 그만둠': s.filter((x) => x.kind === k && x.end === '그만둠').length, '가다가 쓰러짐': s.filter((x) => x.kind === k && x.end === '쓰러짐').length, '걸린 시간(초, 마친 것)': st(s.filter((x) => x.kind === k && x.end === '마침').map((x) => x.dt), 0) }]))
    o['지역마다 곁길에 쓴 시간(초, 한 번 지날 때)'] = Object.fromEntries(REG.map((r) => { const g = {}; for (const p of ps) for (const x of p.more.sides) if (x.region === r) g[`${p.seed}/${x.life}`] = (g[`${p.seed}/${x.life}`] ?? 0) + x.dt; return [r, { 중앙값: R(med(Object.values(g)), 0), '지난 수': Object.keys(g).length }] }))
  }
}
writeFileSync(at('./more.json'), JSON.stringify(out, null, 1) + '\n')

const row = (name, k, bots) => [name, ...bots.map((b) => cell(out[b][k]))]
const why2 = (b, k) => WHY.map((w) => `${out[b][k][w].번}번 (${out[b][k][w].몫}%)`)
const gods = (b, k) => Object.values(out[b][k]).map((x) => `${x.몫}% (${x.목숨})`)
const n = (b, k) => out[b]['쓰러진 뒤'][k]
const back = (b, k) => { const x = n(b, k); return `${cell(x['걸린 시간(초, 되돌아온 목숨만)'])} · 되돌아옴 ${x['되돌아온 목숨']} · 못 하고 또 쓰러짐 ${x['되돌아오기 전에 또 쓰러진 목숨']} · 끊김 ${x['되돌아오기 전에 30분이나 세계 끝에 끊긴 목숨']}` }
const T = (b) => out[b]['수호자와 싸울 때']
const md = `# 더 잰 값 (앞 보고서에 덧붙임)

앞 보고서(\`report.md\`)와 같은 규칙(34698a8), 같은 씨앗 1~8, 30분, 1280×720 화면의 거리 조건이다. 값은 여덟 판의 중앙값(최소~최대)이고, 좋다 · 나쁘다는 적지 않는다. 자세한 값은 \`more.json\`, 다시 돌리려면 \`node run.mjs more1 more2 more\`.
「보통」은 다시 돌려 앞의 원자료와 여덟 판 모두 같은 것을 확인했다.

## 봇

- **보통**: 앞 보고서의 「보통」 그대로.
- **처음**: 유물 카드는 무작위로 고른다. 합성 · 맹세 · 승천 창은 늘 받고 「나중에」는 고르지 않는다(맹세할 신이 여럿이면 그것도 무작위). 움직임은 「보통」과 같다.
- **거리**: 고르기는 「보통」과 같다. 수호자와 싸울 때만 「베기가 닿는 끝에서 6 안쪽」의 둘레를 돈다. 예고 피하기와 체력이 낮을 때 물러서기는 「보통」과 같다. 사람보다 거리를 훨씬 정확히 지키는 봇이라, 「보통」과 함께 양쪽 끝으로 읽는다.
- **곁길**: 고르기와 싸움은 「보통」과 같다. 목숨마다 지금 있는 지역의 숨은 유적 · 비밀 신단 · 보물 숲을 가까운 것부터 모두 들르고 길로 돌아간다. 한 곳에 90초 넘게 걸리면 그 목숨에는 그만둔다.

## 1. 봇 「처음」

${table(['', '보통', '처음'], [
  row('첫 합성(초)', '첫 합성(초)', ['보통', '처음']),
  ['10분 안에 합친 판', ...['보통', '처음'].map((b) => `${out[b]['10분 안에 합친 판']}/8`)],
  row('이긴 수호자(30분)', '이긴 수호자(30분)', ['보통', '처음']),
  row('처음 10분의 고르기 창', '처음 10분의 고르기 창', ['보통', '처음']),
  row('쓰러진 횟수(30분)', '쓰러진 횟수(30분)', ['보통', '처음']),
])}
완성한 신의 수로 나눈 목숨의 몫 (괄호는 목숨의 수). 「끝난 목숨」은 쓰러져서 끝난 것만, 「모든 목숨」은 30분이나 세계 끝에 끊긴 마지막 목숨까지.

${table(['', '0', '1', '2개 이상'], ['보통', '처음'].flatMap((b) => [[`${b} · 끝난 목숨`, ...gods(b, '끝난 목숨에서 완성한 신')], [`${b} · 모든 목숨`, ...gods(b, '모든 목숨에서 완성한 신(끊긴 것도 넣음)')]]))}
## 2. 봇 「거리」

쓰러진 까닭 (마지막에 받은 피해, 여덟 판을 더한 것)

${table(['', '쓰러짐', ...WHY], ['보통', '거리', '처음'].map((b) => [b, sum(out[b]['쓰러진 횟수(30분)'].값), ...why2(b, '쓰러진 까닭(마지막 피해)')]))}
체력이 절반 아래로 내려간 뒤 가장 많이 깎은 것으로 세면

${table(['', ...WHY], ['보통', '거리', '처음'].map((b) => [b, ...why2(b, '쓰러진 까닭(체력 절반 뒤로 가장 큰 피해)')]))}
${table(['', '보통', '거리'], [
  row('쓰러진 횟수(30분)', '쓰러진 횟수(30분)', ['보통', '거리']),
  row('쓰러진 횟수(세계 끝에 닿기 전 10분에)', '쓰러진 횟수(움직인 시간 10분에)', ['보통', '거리']),
  row('이긴 수호자(30분)', '이긴 수호자(30분)', ['보통', '거리']),
  row('세계 끝에 닿은 때(초)', '세계 끝에 닿은 때(초)', ['보통', '거리']),
  ['수호자와 싸운 시간 가운데 붙어 선 몫', ...['보통', '거리'].map((b) => `${T(b)['붙어 선 시간의 몫(%)']}%`)],
  ['닿은 피해를 받은 시간(초, 여덟 판 합)', ...['보통', '거리'].map((b) => T(b)['닿은 피해를 받은 시간(초, 합)'])],
  ['그 가운데 돌진에 받힌 시간(초)', ...['보통', '거리'].map((b) => T(b)['그 가운데 돌진에 받힌 시간(초, 합)'])],
])}
이긴 수호자 싸움의 길이(초). 뒤의 수는 이긴 싸움 / 쓰러진 싸움.

${table(['지역', '보통', '거리'], REG.map((r) => [r, ...['보통', '거리'].map((b) => { const s = out[b]['지역마다 이긴 싸움의 길이(초)'][r]; return `${cell(s)} · ${s['잰 수']} / ${out[b]['지역마다 쓰러진 싸움의 수'][r]}` })]))}
수호자가 아닌 적에게 쓰러진 것은 어디서 시작한 목숨인가 (일어난 뒤 어느 지역의 성소에서 시작할지는 봇이 정한다)

${table(['', '시작한 지역', '목숨', '수호자에게 쓰러짐', '수호자가 아닌 적에게 쓰러짐'], BOTS.flatMap((b) => Object.entries(out[b]['시작한 지역으로 나눈 목숨']).map(([k, v]) => [b, k, ...Object.values(v)])))}
## 3. 쓰러진 뒤

쓰러진 때부터 잰다. 쓰러져 있는 3.4초는 들어 있고, 쓰러짐 창을 읽고 강화를 고르는 시간은 봇에게 없어 빠져 있다.
「센 정도」는 피해 × 공격 속도 × √(최대 체력/100) 이다. 이번 목숨의 레벨 · 완성한 신 · 승천과 메긴교르드 · 헤르메스의 신발, 쓰러진 뒤 새로 산 강화가 들어가고, 묠니르처럼 유물이 따로 주는 피해는 들어가지 않는다. 그래서 유물 단계의 합도 함께 쟀다.

${table(['', '보통', '처음'], [
  ['쓰러짐', ...['보통', '처음'].map((b) => n(b, '쓰러짐'))],
  ['다시 적을 맞힐 때까지(초)', ...['보통', '처음'].map((b) => cell(n(b, '다시 적을 맞힐 때까지(초, 쓰러져 있는 3.4초 포함)')))],
  ['일어난 직후 센 정도(직전의 %)', ...['보통', '처음'].map((b) => cell(n(b, '일어난 직후 센 정도(쓰러지기 직전의 %)')))],
  ['센 정도가 직전만큼(초)', ...['보통', '처음'].map((b) => back(b, '센 정도가 그대로'))],
  ['센 정도가 직전의 절반(초)', ...['보통', '처음'].map((b) => back(b, '센 정도가 절반으로'))],
  ['유물 단계의 합이 직전만큼(초)', ...['보통', '처음'].map((b) => back(b, '유물 단계의 합이 그대로'))],
  ...['1~3', '4~6', '7~10'].map((k) => [`${k}지역에서 쓰러진 것: 센 정도가 직전만큼(초)`, ...['보통', '처음'].map((b) => { const x = n(b, '쓰러진 지역으로 나눈 센 정도')[k]; return `${cell(x['걸린 시간(초)'])} · ${x['되돌아온 목숨']}/${x.쓰러짐}` })]),
  ['나를 쓰러뜨린 수호자를 이길 때까지(초)', ...['보통', '처음'].map((b) => { const x = n(b, '나를 쓰러뜨린 수호자를 이길 때까지(초, 사이에 또 쓰러진 것도 넣음)'); return `${cell(x.시간)} · 이김 ${x['이긴 것']} · 30분 안에 못 이김 ${x['30분 안에 못 이긴 것']}` })],
])}
## 4. 마을에서만 할 수 있는 일이 처음 쓸모 있는 때

성소의 창에는 「신앙 바치기」와 「성소로 이동」만 있다. 아래 넷은 모두 마을에서만 된다. 봇은 쇳조각과 장비를 쓰지 않으므로 네 값은 서로 따로 잰 것이다(하나를 하면 다른 것은 늦어진다).

- 강화: 가진 장비 하나라도 쇳조각이 값만큼 모임 · 벼리기: 쇳조각 12개
- 갈아 끼우기: 같은 칸에 찬 것보다 점수(화면이 견줄 때 쓰는 값)가 높은 장비가 생김 · 수호신 바꾸기: 찾아낸 신이 둘

${table(['게임 시간(초)', '보통', '처음'], ['강화', '벼리기', '갈아 끼우기', '수호신 바꾸기'].map((k) => [k, ...['보통', '처음'].map((b) => cell(out[b]['마을에서만 되는 일이 처음 쓸모 있는 때(초)'][k]))]))}
첫 목숨 뒤로 마을에서 시작한 목숨은 보통 ${out.보통['첫 목숨 뒤로 마을에서 시작한 목숨']}, 처음 ${out.처음['첫 목숨 뒤로 마을에서 시작한 목숨']}이다(봇은 성소에서 일어나 마을로 돌아가지 않는다).

## 5. 곁길을 다 들르는 봇

길 찾기는 된다(지도의 칸으로 가장 가까운 길을 찾는다).

${table(['', '보통', '곁길'], [
  row('이긴 수호자(10분)', '이긴 수호자(10분)', ['보통', '곁길']),
  row('이긴 수호자(30분)', '이긴 수호자(30분)', ['보통', '곁길']),
  row('영구 전투력(10분, 배)', '영구 전투력(10분, 배)', ['보통', '곁길']),
  row('영구 전투력(30분, 배)', '영구 전투력(30분, 배)', ['보통', '곁길']),
  row('쓰러진 횟수(30분)', '쓰러진 횟수(30분)', ['보통', '곁길']),
  row('세계 끝에 닿은 때(초)', '세계 끝에 닿은 때(초)', ['보통', '곁길']),
  row('처음 10분의 고르기 창', '처음 10분의 고르기 창', ['보통', '곁길']),
])}
${table(['', '마침', '90초 넘어 그만둠', '가다가 쓰러짐', '걸린 시간(초)'], Object.entries(out.곁길['곁길에 들른 것']).map(([k, v]) => [k, v.마침, v['90초 넘어 그만둠'], v['가다가 쓰러짐'], cell(v['걸린 시간(초, 마친 것)'])]))}
영구 전투력은 게임이 보여 주는 전투력(제단의 강화 · 별 · 장비)이다. 쓰러져야 강화를 사므로, 덜 쓰러지는 봇은 더 멀리 가고도 이 값이 낮을 수 있다.
`
writeFileSync(at('./more.md'), md)
console.log(md)
