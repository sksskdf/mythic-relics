const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json', 'utf8')))
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); const n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const P = { thor: ['mjolnir', 'megingjord'], odin: ['gungnir', 'huginn'], loki: ['loki', 'draupnir'], athena: ['aegis', 'nike'], poseidon: ['trident', 'medusa'], twins: ['apollo', 'artemis'], hades: ['hades', 'fenrir'], hephaestus: ['hephaestus', 'brisingamen'], zeus: ['aegis', 'kronos'], hermes: ['hermes', 'nike'], freyja: ['brisingamen', 'idun'], valkyrie: ['gungnir', 'sleipnir'] }
let F = 0, G = 0
for (const bot of ['보통', '거리', '처음', '처음·거리']) {
  const R = runs.filter((r) => r.bot === bot)
  let same = 0, sc = 0, sp = 0, diff = 0, dc = 0
  for (const r of R) { const L = r.lives.filter((l) => l.gods.length); for (let i = 1; i < L.length; i++) { const p = L[i - 1].gods[0], g = L[i].gods[0], c = (P[p] || []).includes(L[i].carry), pat = L[i].patron === p; if (g === p) { same++; if (c) sc++; if (pat) sp++ } else { diff++; if (c) dc++ } } }
  // 첫 목숨에 이긴 수호자와 그 뒤에 이긴 수호자
  let a = 0, b = 0, ta = 0
  for (const r of R) { const e = r.lives[0].dead ? r.lives[0].t1 : 1800; ta += e; for (const w of Object.values(r.won)) if (w.t != null) (w.t <= e ? a++ : b++) }
  F += a; G += b
  // 첫 목숨보다 먼 지역까지 간 목숨
  let far = 0, n = 0; for (const r of R) for (const l of r.lives.slice(1)) { if (!l.dead) continue; n++; if (l.far > r.lives[0].far) far++ }
  // 둘째 목숨부터 시작할 때 가진 유물
  const rel = R.flatMap((r) => r.lives.slice(1).filter((l) => l.dead).map((l) => l.relics)), rel1 = R.map((r) => r.lives[0].relics)
  console.log(bot, '같은 신', same, '이어받은 유물이 그 신의 짝', sc, '수호신이 그 신', sp, '| 다른 신', diff, '이어받은 유물이 앞 신의 짝', dc, '| 이긴 수호자 첫 목숨', a, '그 뒤', b, '첫 목숨 평균', (ta / R.length / 60).toFixed(1) + '분', '| 첫 목숨보다 멀리', far + '/' + n, '| 목숨마다 얻은 유물 첫', med(rel1), '그 뒤', med(rel))
}
console.log('네 봇 모두: 첫 목숨에 이긴 수호자', F, '그 뒤', G)
