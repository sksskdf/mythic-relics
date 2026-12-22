// 막힌 시간을 30분 끝까지 넣어 센 것, 곁길 봇이 들른 신단과 유적의 지역 수, 앞과 같은 신의 까닭, 처음 10분의 정예 창
const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json', 'utf8')))
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); const n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const r1 = (x) => (x == null ? '-' : Math.round(x * 10) / 10)
for (const bot of ['보통', '거리', '처음', '처음·거리', '곁길']) {
  const R = runs.filter((r) => r.bot === bot)
  const S = R.map((r) => { const t = [0, ...Object.values(r.won).map((w) => w.t).filter((x) => x != null && x <= 1800).sort((a, b) => a - b), 1800]; let m = 0; for (let i = 1; i < t.length; i++) m = Math.max(m, t[i] - t[i - 1]); return m / 60 })
  console.log(bot, '30분 끝까지 넣어 막힌 시간 가운데', r1(med(S)), '10분 안', S.filter((x) => x <= 10).length + '/' + S.length)
  const el = R.map((r) => r.windows.filter((w) => w.t <= 600 && w.from === 'elite').length)
  console.log('   정예 창', med(el), '수호자 창', med(R.map((r) => r.windows.filter((w) => w.t <= 600 && w.from === 'guardian').length)), '합치기 창', med(R.map((r) => r.windows.filter((w) => w.t <= 600 && w.from === 'fuse').length)))
  const w4 = R.map((r) => Object.values(r.won).filter((w) => w.t != null).length)
  console.log('   30분에 이긴 수호자', med(w4), '| 첫 목숨에 이긴 수호자', med(R.map((r) => Object.values(r.won).filter((w) => w.t != null && w.t <= (r.lives[0].dead ? r.lives[0].t1 : 1800)).length)), '| 첫 목숨이 끝난 때', r1(med(R.filter((r) => r.lives[0].dead).map((r) => r.lives[0].t1 / 60))))
  if (bot === '곁길') console.log('   sides', JSON.stringify(R[0].more.sides).slice(0, 500))
}
