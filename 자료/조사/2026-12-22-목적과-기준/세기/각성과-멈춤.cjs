// god-awake · still 원자료를 따로 다시 센다
const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/'
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); const n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const A = JSON.parse(fs.readFileSync(D + 'god-awake.json', 'utf8'))
console.log(Object.keys(A))
for (const key of Object.keys(A).filter((k) => /푼 것|묶은 것/.test(k))) {
  const g = A[key]; if (typeof g !== 'object') continue
  let ok = 0; const K = {}
  for (const [n, r] of Object.entries(g)) {
    if (!r || !r['합친 쪽 잡은 수']) continue
    const a = med(r['합친 쪽 잡은 수'].값), b = med(r['합치지 않은 쪽 잡은 수'].값), da = r['합친 쪽 쓰러진 수(합)'], db = r['합치지 않은 쪽 쓰러진 수(합)']
    const p1 = a / b >= 1.3, p2 = db > 0 && da <= db / 2
    K[n] = a; if (p1 || p2) ok++
    console.log(key, n, a, b, (a / b).toFixed(3), da, db, p1 ? '배율' : '', p2 ? '쓰러짐' : '')
  }
  const v = Object.values(K); console.log(key, '들어맞음', ok, '가장 센 / 약한', Math.max(...v), Math.min(...v), (Math.max(...v) / Math.min(...v)).toFixed(2), JSON.stringify(Object.entries(K).sort((x, y) => y[1] - x[1])))
}
const S = JSON.parse(fs.readFileSync(D + 'still.json', 'utf8'))
for (const where of ['길', '수호자']) for (const [reg, r] of Object.entries(S[where])) for (const [who, x] of Object.entries(r)) console.log(where, reg, who, x.끝, JSON.stringify(x.판마다.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => /씨앗|끝|체력|시간|길이|잡은|원인|까닭/.test(k))))).slice(0, 700))
