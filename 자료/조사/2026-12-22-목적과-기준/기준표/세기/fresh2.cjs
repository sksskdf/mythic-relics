// 3-2 · 4-3 을 새 기록(out/c24.json: 네 봇 · 씨앗 1~24)에서 센다   (node fresh2.cjs <measure-1222 폴더>)
const fs = require('fs'), D = process.argv[2] + '/'
const runs = JSON.parse(fs.readFileSync(D + 'out/c24.json')), old = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json')))
const med = (a) => { a = [...a].sort((x, y) => x - y); const n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : null }
const B = ['보통', '거리', '처음', '처음·거리']
if (require.main === module) console.log('앞서 돌린 판과 같은 판', runs.filter((r) => { const o = old.find((x) => x.bot === r.bot && x.seed === r.seed); return JSON.stringify(o.prints) === JSON.stringify(r.prints) && JSON.stringify(o.fights) === JSON.stringify(r.fights) }).length + '/' + runs.length)
// 3-2: 수호자와 싸우는 동안은 시계를 멈춘다. 장비는 바로 찬 것만. 레벨 오름은 세지 않는다. 열째 수호자를 이긴 뒤는 보지 않는다
exports.gaps = (r, lim = 1800) => {
  const w10 = r.fights.find((f) => f.r === 10 && f.end === '이김'), end = Math.min(lim, w10 ? w10.t0 + w10.dt : 1800)
  const F = r.fights.map((f) => [f.t0, f.t0 + f.dt]), clock = (t) => t - F.reduce((s, [a, b]) => s + Math.max(0, Math.min(t, b) - a), 0)
  const t = [0, ...r.fresh.filter((x) => x.k !== '레벨' && x.k !== '장비').map((x) => x.t), ...r.worn].filter((x) => x <= end).sort((a, b) => a - b); t.push(end)
  const g = []; for (let i = 1; i < t.length; i++) g.push(clock(t[i]) - clock(t[i - 1]))
  return { g, min: end / 60 }
}
if (require.main === module) for (const b of B) {
  const R = runs.filter((r) => r.bot === b), G = R.map((r) => exports.gaps(r)), n = G.map((x) => x.g.filter((y) => y > 60).length)
  const row = {}; for (const k of [0, 1, 2, 3, 4, 5, 6, 8, 10]) row[k] = n.filter((x) => x <= k).length
  console.log(b, '| 1분 넘긴 틈의 수', [...n].sort((x, y) => x - y).join(' '), '| 한가운데', med(n), '| k번 이하인 판', JSON.stringify(row), '| 가장 긴 틈(한가운데)', Math.round(med(G.map((x) => Math.max(...x.g)))))
}
// 4-3: 수호자마다 처음 이긴 싸움에서 터뜨린 공격의 가짓수 (S 내리찍기 · 1 · 2 · 3)
if (require.main === module) for (const b of B) {
  const R = runs.filter((r) => r.bot === b), row = []
  for (let g = 1; g <= 10; g++) {
    const v = R.map((r) => { const f = r.fights.find((x) => x.r === g && x.end === '이김'); return f && r.moves.find((m) => m.r === g && Math.abs(m.t0 - f.t0) < 0.02) }).filter(Boolean)
    row.push(`${g}: 넷 다 ${v.filter((m) => m.hit.length === 4).length}/${v.length} (가짓수 ${v.length ? med(v.map((m) => m.hit.length)) : '-'})`)
  }
  console.log(b, '|', row.join(' · '))
}
