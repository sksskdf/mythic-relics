// 바뀐 문장의 「지금」을 원자료에서 다시 센다: 1-1 · 1-2 · 1-5 · 2-2 · 3-3 · 3-4   (node again.cjs <measure-1222 폴더>)
const fs = require('fs'), D = process.argv[2] + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json')))
const med = (a) => { a = [...a].sort((x, y) => x - y); const n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : null }
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100)
const B = ['보통', '거리', '처음', '처음·거리', '곁길'], by = (b) => runs.filter((r) => r.bot === b)
const out = {}
for (const b of B) {
  const R = by(b), o = (out[b] = {})
  // 1-1: 쓰러져 끝난 목숨 가운데, 처음 합친 때부터 쓰러질 때까지 60초가 넘은 것
  const L = R.flatMap((r) => r.lives.filter((l) => l.dead).map((l) => { const f = r.fresh.find((x) => x.k === '합성' && x.t >= l.t0 && x.t <= l.t1); return { first: l.life === 1, god: l.gods.length > 0, sec: f ? l.t1 - f.t : null } }))
  o['1-1'] = { 끝난목숨: L.length, 신: L.filter((l) => l.god).length, 신60초: L.filter((l) => l.sec > 60).length, 첫목숨: `${L.filter((l) => l.first && l.sec > 60).length}/${L.filter((l) => l.first).length}`, 뒤목숨: `${L.filter((l) => !l.first && l.sec > 60).length}/${L.filter((l) => !l.first).length}` }
  // 1-5: 신이 된 목숨끼리 차례로. 앞에 그런 목숨이 둘 있는 것만
  let two = 0, n2 = 0, one = 0, n1 = 0, kinds = []
  for (const r of R) { const g = r.lives.filter((l) => l.gods.length).map((l) => l.gods[0]); kinds.push(new Set(g).size); g.forEach((x, i) => { if (i >= 1) { n1++; if (x !== g[i - 1]) one++ } if (i >= 2) { n2++; if (x !== g[i - 1] && x !== g[i - 2]) two++ } }) }
  o['1-5'] = { 앞의둘과다름: `${two}/${n2}`, 바로앞과다름: `${one}/${n1}` }
  // 2-2: 같은 성소에서 레벨 1로 다시 시작한 목숨끼리, 시작한 그 지역을 지난 시간을 바로 앞의 것과 견준다
  let fast = 0, late = 0, died = 0, nopass = 0; const q = [], kth = {}
  for (const r of R) {
    const prev = {}
    for (const l of r.lives) {
      if (l.life === 1) continue
      const s = r.more.froms[l.life]; if (!s) continue
      const p = r.passes.find((x) => x.life === l.life && x.r === s)
      if (!p) { nopass++; continue }
      if (p.toLair == null && !p.died) continue // 30분이 끝나 모르는 것
      const t = p.toLair == null ? Infinity : p.toLair
      if (prev[s]) { const a = prev[s].at(-1); if (t < a) fast++; else { late++; if (t === Infinity) died++ } if (a < 1e9 && t < 1e9) q.push(t / a) }
      ;(prev[s] ??= []).push(t)
    }
  }
  o['2-2'] = { 빨라짐: `${fast}/${fast + late}`, 가다가쓰러짐: died, '걸린 시간 ÷ 지난번(한가운데)': r2(med(q)), 통과가없음: nopass }
  // 3-3: 처음 10분에 고르는 창 (합치기 · 승천 · 바칠 신까지 모두)
  const w = R.map((r) => r.windows.filter((x) => x.t <= 600).length)
  o['3-3'] = { 한가운데: med(w), 가장적은판: Math.min(...w), 가장많은판: Math.max(...w), '20번 이하': w.filter((x) => x <= 20).length + '/' + w.length }
  const h = R.flatMap((r) => r.more.backs.map((x) => x.hit))
  o['3-4'] = { 한가운데: r2(med(h.filter((x) => x != null))), 가장늦은것: Math.max(...h.filter((x) => x != null)), 수: h.length, 모름: h.filter((x) => x == null).length }
}
console.log(JSON.stringify(out, null, 1).replace(/\n {3,}/g, ' '))
const g = JSON.parse(fs.readFileSync(D + 'god-awake.json'))['각성을 푼 것']
for (const [k, x] of Object.entries(g)) { const a = x['합친 쪽 잡은 수'].중앙값, b = x['합치지 않은 쪽 잡은 수'].중앙값, da = x['합친 쪽 쓰러진 수(합)'], db = x['합치지 않은 쪽 쓰러진 수(합)']; const m = a / b >= 1.3, d = a >= b && db > 6 && da <= db / 2; console.log(k, r2(a / b), `${db}→${da}`, m ? '배율' : '', d ? '쓰러짐' : '', m || d ? 'O' : 'X') }
