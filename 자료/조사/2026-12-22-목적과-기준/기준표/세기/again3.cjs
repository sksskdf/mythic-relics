// 깬 뒤에 바뀐 셈: 3-2 빈 1분의 수(긴 틈은 1분마다 하나) · 3-3 가장 잦은 10분   (node again3.cjs <measure-1222 폴더>)
const fs = require('fs'), D = process.argv[2] + '/', { gaps } = require('./fresh2.cjs')
const J = (f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json')), c24 = J('c24'), old = ['s24a', 's24b', 's24c'].flatMap(J)
const med = (a) => { a = [...a].sort((x, y) => x - y); const n = a.length; return (a[(n - 1) >> 1] + a[n >> 1]) / 2 }
exports.empty = (r) => gaps(r).g.reduce((s, x) => s + Math.floor(x / 60), 0)
// 가장 잦은 10분: 창이 뜬 때마다 거기서부터 600초 안의 창을 센다
exports.busy = (r) => { const t = r.windows.map((w) => w.t).sort((a, b) => a - b); let m = 0; for (let i = 0, j = 0; j < t.length; j++) { while (t[j] - t[i] > 600) i++; m = Math.max(m, j - i + 1) } return m }
if (require.main === module) for (const b of ['보통', '거리', '처음', '처음·거리']) {
  const n = c24.filter((r) => r.bot === b).map(exports.empty).sort((x, y) => x - y), w = old.filter((r) => r.bot === b).map(exports.busy)
  console.log(b, '| 빈 1분', n.join(' '), '한가운데', med(n), [3, 4, 5, 6].map((k) => k + '이하 ' + n.filter((x) => x <= k).length).join(' '), '| 가장 잦은 10분', med(w), Math.min(...w), Math.max(...w))
}
