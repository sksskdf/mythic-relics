// 새 2-4 를 넘은 판이 세계 끝에 닿은 판인지, 2-2 를 1·2·4 번으로 줄이면, 다시 지나는 길을 지역마다
const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json', 'utf8')))
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); const n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const r1 = (x) => (x == null ? '-' : Math.round(x * 10) / 10)
for (const bot of ['보통', '거리', '처음', '처음·거리', '곁길']) {
  const R = runs.filter((r) => r.bot === bot)
  const S = R.map((r) => { const end = r.endT ?? 1800; const t = [0, ...Object.values(r.won).map((w) => w.t).filter((x) => x != null && x <= end).sort((a, b) => a - b), end]; let m = 0, at = 0; for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > m) { m = t[i] - t[i - 1]; at = i } return { seed: r.seed, m: m / 60, end: r.endT, won: Object.values(r.won).filter((w) => w.t != null).length, at } })
  const ok = S.filter((x) => x.m <= 10)
  console.log(bot, '넘은 판', ok.length, '그 가운데 세계 끝에 닿은 판', ok.filter((x) => x.end != null).length, JSON.stringify(ok.map((x) => [x.seed, r1(x.m), x.end && Math.round(x.end)])), '| 끝에 닿았는데 못 넘은 판', S.filter((x) => x.end != null && x.m > 10).length, '| 막힌 자리(몇 번째 수호자 앞)', JSON.stringify(S.reduce((a, x) => ((a[x.at] = (a[x.at] || 0) + 1), a), {})))
}
// 2-2: 한 번 · 두 번 · 네 번 (· 여덟 번)
const L = JSON.parse(fs.readFileSync(D + 'out/late.json', 'utf8'))
const rows = Array.isArray(L) ? L : L.rows ?? Object.values(L).find(Array.isArray)
console.log('late 줄', rows.length, Object.keys(rows[0]).join(' '), JSON.stringify(rows[0]).slice(0, 300))
