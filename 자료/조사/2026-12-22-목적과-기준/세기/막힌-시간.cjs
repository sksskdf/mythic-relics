// 2-1의 막힌 시간, 차례 표 「1번과 3번」의 창 수, 새로 이긴 수호자 가운데 첫 목숨의 몫을 원자료에서 센다.
// 막힌 시간은 세계 끝에 닿은 때까지만 센다.
const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json', 'utf8')))
const med = (a) => { a = [...a].sort((x, y) => x - y); const n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const r1 = (x) => Math.round(x * 10) / 10
const NAME = { 보통: '아는 봇, 붙어', 거리: '아는 봇, 떨어져', 처음: '처음 봇, 붙어', '처음·거리': '처음 봇, 떨어져' }
let ok = 0, okEnd = 0, won = 0, wonFirst = 0
for (const b of Object.keys(NAME)) {
  const R = runs.filter((r) => r.bot === b)
  const S = R.map((r) => {
    const w = Object.values(r.won).map((x) => x.t).filter((t) => t != null && t <= 1800).sort((x, y) => x - y)
    const end = w.length === 10, t = [0, ...w, ...(end ? [] : [1800])]
    let m = 0
    for (let i = 1; i < t.length; i++) m = Math.max(m, t[i] - t[i - 1])
    const life = r.lives[0].dead ? r.lives[0].t1 : 1800
    won += w.length; wonFirst += w.filter((x) => x <= life).length
    return { m: m / 60, end }
  })
  const near = S.filter((x) => x.m <= 10)
  ok += near.length; okEnd += near.filter((x) => x.end).length
  const win = R.map((r) => r.windows.filter((w) => w.t <= 600)), fuse = win.map((w) => w.filter((x) => x.from === 'fuse').length)
  console.log(NAME[b], '| 막힌 시간(분) 가운데', r1(med(S.map((x) => x.m))), '| 10분을 넘지 않은 판', near.length + '/' + R.length, '| 끝까지 간 판', S.filter((x) => x.end).length, '| 처음 10분의 창', med(win.map((w) => w.length)), '그 가운데 합치기 · 승천 · 바칠 신', med(fuse))
}
console.log('모두: 10분을 넘지 않은 판', ok, '그 가운데 끝까지 간 판', okEnd, '| 새로 이긴 수호자', won, '첫 목숨에', wonFirst, Math.round((100 * wonFirst) / won) + '%')
