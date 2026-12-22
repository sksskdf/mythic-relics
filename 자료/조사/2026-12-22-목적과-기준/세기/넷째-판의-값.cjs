// 넷째 판에 쓸 값: 아는 봇 = 보통 · 거리, 처음 봇 = 처음 · 처음·거리. 두 싸움법 가운데 못한 쪽을 쓴다.
const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json', 'utf8')))
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); const n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const pct = (a, b) => `${a}/${b} (${((a / b) * 100).toFixed(1)}%)`
const BOTS = ['보통', '거리', '처음', '처음·거리', '곁길']
console.log('목숨의 열쇠', Object.keys(runs[0].lives[0]).join(' '), '| 창', JSON.stringify(runs[0].windows[0]), '| 판', Object.keys(runs[0]).join(' '))
for (const bot of BOTS) {
  const R = runs.filter((r) => r.bot === bot)
  const dead = R.flatMap((r) => r.lives.map((l, i) => ({ ...l, i })).filter((l) => l.dead))
  const first = dead.filter((l) => l.i === 0), later = dead.filter((l) => l.i > 0)
  const g = (list, k) => pct(list.filter((l) => l.gods.length >= k).length, list.length)
  console.log(`\n== ${bot}`)
  console.log('1-5 모두', g(dead, 1), '신 둘', g(dead, 2), '| 첫 목숨', g(first, 1), '| 둘째부터', g(later, 1))
  const w = (r) => r.windows.filter((x) => x.t <= 600)
  console.log('3-3 하나씩', med(R.map((r) => w(r).length)), '합치기 빼고', med(R.map((r) => w(r).filter((x) => x.from !== 'fuse').length)), '합치기만', med(R.map((r) => w(r).filter((x) => x.from === 'fuse').length)), '정예만', med(R.map((r) => w(r).filter((x) => x.from === 'elite').length)), '합치기 뺀 가장 적은 판', Math.min(...R.map((r) => w(r).filter((x) => x.from !== 'fuse').length)))
  // 막힌 시간: 30분이 끝날 때까지 (세계 끝에 닿은 뒤도 넣음)
  const S = R.map((r) => { const t = [0, ...Object.values(r.won).map((x) => x.t).filter((x) => x != null && x <= 1800).sort((a, b) => a - b), 1800]; let m = 0; for (let i = 1; i < t.length; i++) m = Math.max(m, t[i] - t[i - 1]); return m / 60 })
  console.log('2-3 막힘', med(S).toFixed(1), '10분 안', S.filter((x) => x <= 10).length + '/' + S.length, '가장 짧은', Math.min(...S).toFixed(1))
  // 이어받은 유물이 앞 신의 재료인 몫
  const P = { thor: ['mjolnir', 'megingjord'], odin: ['gungnir', 'huginn'], loki: ['loki', 'draupnir'], athena: ['aegis', 'nike'], poseidon: ['trident', 'medusa'], twins: ['apollo', 'artemis'], hades: ['hades', 'fenrir'], hephaestus: ['hephaestus', 'brisingamen'], zeus: ['aegis', 'kronos'], hermes: ['hermes', 'nike'], freyja: ['brisingamen', 'idun'], valkyrie: ['gungnir', 'sleipnir'] }
  let n = 0, same = 0, mat = 0
  for (const r of R) { const L = r.lives.filter((l) => l.gods.length); for (let i = 1; i < L.length; i++) { n++; if (L[i].gods[0] === L[i - 1].gods[0]) same++; if ((P[L[i - 1].gods[0]] || []).includes(L[i].carry)) mat++ } }
  console.log('1-7 같은 신', pct(same, n), '이어받은 유물이 앞 신의 재료', pct(mat, n))
  console.log('목숨마다 얻은 유물: 첫', med(R.map((r) => r.lives[0].relics)), '둘째부터(끝난 것)', med(later.map((l) => l.relics)), '| 목숨 길이(분) 첫', (med(first.map((l) => l.t1 - l.t0)) / 60).toFixed(1), '둘째부터', (med(later.map((l) => l.t1 - l.t0)) / 60).toFixed(1))
  const wonT = R.map((r) => Object.values(r.won).filter((x) => x.t != null && x.t <= 600).length)
  console.log('10분에 이긴 수호자', med(wonT))
}
// 1-8 짝지은 차이 (같은 씨앗끼리)
for (const [a, b] of [['보통', '처음'], ['거리', '처음·거리']]) {
  const v = (bot) => Object.fromEntries(runs.filter((r) => r.bot === bot).map((r) => [r.seed, Object.values(r.won).filter((x) => x.t != null && x.t <= 600).length]))
  const A = v(a), B = v(b), d = Object.keys(A).map((s) => A[s] - B[s]), m = d.reduce((x, y) => x + y, 0) / d.length
  console.log('1-8', a, '-', b, '평균 차이', m.toFixed(2), '더 이긴 판', d.filter((x) => x > 0).length, '같은 판', d.filter((x) => x === 0).length, '진 판', d.filter((x) => x < 0).length)
}
// 1-12 신끼리
const G = JSON.parse(fs.readFileSync(D + 'god-awake.json', 'utf8'))['각성을 푼 것']
const K = Object.entries(G).filter(([, r]) => r && r['합친 쪽 잡은 수']).map(([n, r]) => [n, med(r['합친 쪽 잡은 수'].값), r['합친 쪽 쓰러진 수(합)']]).sort((x, y) => y[1] - x[1])
const top = K[0], kept = K.filter((x) => x[2] > top[2] / 2)
console.log('\n1-12', JSON.stringify(K), '| 덜 쓰러지는 신을 빼면', kept.map((x) => x[0]).join(' '), (top[1] / kept[kept.length - 1][1]).toFixed(2), '| 다 넣으면', (top[1] / K[K.length - 1][1]).toFixed(2))
// 6-8
const T = JSON.parse(fs.readFileSync(D + 'still.json', 'utf8'))
for (const r of ['1지역', '4지역', '7지역']) { const x = T.길[r]['멈춘 것'], y = T.수호자[r]['멈춘 것']; console.log('6-8', r, '길', x.끝, '가장 낮은 체력', JSON.stringify(x['가장 낮은 체력(%)'].값), '| 수호자', y.끝) }
