// 2-2: 같은 성소에서 레벨 1로 다시 시작한 목숨끼리, 지나는 지역마다 바로 앞의 그런 목숨과 견준다   (node again2.cjs <measure-1222 폴더>)
const fs = require('fs'), D = process.argv[2] + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json')))
// 걷는 시간: 입구 성소에서 터까지 길의 길이 ÷ 신발 없는 빠르기 68 (measure-1222/route.ts)
const WALK = [0, 23.9, 20.5, 21.6, 22.5, 20.8, 21.2, 21.4, 19.5, 20.9, 22]
const med = (a) => { a = [...a].sort((x, y) => x - y); const n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : null }
for (const b of ['보통', '거리', '처음', '처음·거리']) {
  let up = 0, n = 0, floor = 0, died = 0, bothDied = 0; const by = {}, q = [], far = [0, 0, 0]
  for (const r of runs.filter((r) => r.bot === b)) {
    const prev = {}
    for (const l of r.lives) {
      const s = r.more.froms[l.life]; if (l.life === 1 || !s) continue
      const P = Object.fromEntries(r.passes.filter((p) => p.life === l.life && (p.toLair != null || p.died)).map((p) => [p.r, p.toLair ?? Infinity])), Q = prev[s]
      if (Q) for (const g of Object.keys(P)) if (Q[g] !== undefined) {
        if (P[g] <= 1.2 * WALK[g] && Q[g] <= 1.2 * WALK[g]) { floor++; continue }
        const w = P[g] < Q[g]; n++; if (w) up++; if (P[g] === Infinity) { died++; if (Q[g] === Infinity) bothDied++ }
        const c = (by[g] ??= [0, 0]); c[1]++; if (w) c[0]++
        if (P[g] < 1e9 && Q[g] < 1e9) q.push(P[g] / Q[g])
      }
      prev[s] = P
    }
  }
  console.log(b, `| 빨라짐 ${up}/${n} (${Math.round((up / n) * 100)}%) · 가다가 쓰러짐 ${died}(둘 다 ${bothDied}) · 두 번 다 걷는 시간의 1.2배 안이라 뺀 것 ${floor} · 걸린 시간 ÷ 지난번 ${med(q).toFixed(2)} |`, Object.entries(by).map(([k, v]) => k + '지역 ' + v.join('/')).join(' · '))
}
