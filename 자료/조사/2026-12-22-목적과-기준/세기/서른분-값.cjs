// 스물네 판 원자료에서 초안에 쓸 값을 처음부터 다시 센다. 보고서(seeds24.md)와 따로 짰다.
const fs = require('fs')
const D = (process.argv[2] || __dirname + '/../재기') + '/out/'
const runs = ['s24a', 's24b', 's24c'].flatMap((f) => JSON.parse(fs.readFileSync(D + f + '.json', 'utf8')))
const med = (a) => { a = a.filter((x) => x != null).sort((x, y) => x - y); const n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
const r1 = (x) => (x == null ? '-' : Math.round(x * 10) / 10)
const pc = (a, b) => `${a}/${b} (${Math.round((1000 * a) / b) / 10}%)`
const T = 1800
const NAME = { 보통: '아는 봇', '처음·거리': '처음 봇', 곁길: '곁길 봇', 처음: '(처음)', 거리: '(거리)' }
const wonAt = (r, t) => Object.values(r.won).filter((w) => w.t != null && w.t <= t).length
for (const bot of ['보통', '처음·거리', '곁길', '처음', '거리']) {
  const R = runs.filter((r) => r.bot === bot)
  console.log(`\n===== ${NAME[bot]} · ${bot} · ${R.length}판 · 씨앗 ${Math.min(...R.map((r) => r.seed))}~${Math.max(...R.map((r) => r.seed))}`)
  const first = (k) => med(R.map((r) => r.first[k]))
  console.log('1-1 첫 목숨이 끝나기 전에 합친 판', pc(R.filter((r) => r.first['합성'] != null && r.first['합성'] <= (r.lives[0].dead ? r.lives[0].t1 : T)).length, R.length), '첫 합치기', r1(first('합성')))
  const dead = R.flatMap((r) => r.lives.filter((l) => l.dead).map((l) => ({ ...l, seed: r.seed })))
  const g = (n, L) => pc(L.filter((l) => l.gods.length >= n).length, L.length)
  const L1 = dead.filter((l) => l.life === 1), L2 = dead.filter((l) => l.life > 1)
  console.log('1-5 끝난 목숨 신1+', g(1, dead), '신2+', g(2, dead), '| 첫 목숨 신1+', g(1, L1), '신2+', g(2, L1), '| 둘째부터 신1+', L2.length ? g(1, L2) : '-', '신2+', L2.length ? g(2, L2) : '-')
  console.log('1-6 승천', pc(R.filter((r) => r.first['승천'] != null).length, R.length), '가운데', r1(first('승천')), '| 목숨 안에 승천한 끝난 목숨', pc(dead.filter((l) => l.asc).length, dead.length))
  let same = 0, all = 0; const cnt = {}
  for (const r of R) { let p = null; for (const l of r.lives) if (l.gods.length) { cnt[l.gods[0]] = (cnt[l.gods[0]] || 0) + 1; if (p) { all++; if (p === l.gods[0]) same++ } p = l.gods[0] } }
  const tot = Object.values(cnt).reduce((a, b) => a + b, 0), top = Object.entries(cnt).sort((a, b) => b[1] - a[1])
  console.log('1-7 앞과 다른 첫 신', all ? pc(all - same, all) : '-', '| 가장 잦은 신', top.slice(0, 3).map(([k, v]) => k + ' ' + pc(v, tot)).join(', '))
  console.log('1-8 · 4-3 10분에 이긴 수호자', med(R.map((r) => wonAt(r, 600))), '| 30분', med(R.map((r) => wonAt(r, T))))
  const downs = R.flatMap((r) => r.downs)
  console.log('2-1 쓰러질 때 살 것', pc(downs.filter((d) => d.buys > 0).length, downs.length))
  // 되찾기: 30분이 2분 전에 끊은 것은 뺀다
  const B = R.flatMap((r) => r.more.backs), Bk = B.filter((b) => !(b.full == null && b.end === '30분' && b.lasted < 120) && !(b.end === '30분' && b.lasted < 120 && !(b.full <= 120)))
  console.log('2-3 2분 안에 되찾음', pc(Bk.filter((b) => b.full != null && b.full <= 120).length, Bk.length), '뺌', B.length - Bk.length)
  // 막힌 시간: 새 수호자를 이긴 때 사이의 가장 긴 간격
  const stuck = R.map((r) => { const end = r.endT ?? T; const t = [0, ...Object.values(r.won).map((w) => w.t).filter((x) => x != null && x <= end).sort((a, b) => a - b), end]; let m = 0; for (let i = 1; i < t.length; i++) m = Math.max(m, t[i] - t[i - 1]); return m / 60 })
  for (const lim of [8, 10, 12, 15]) process.stdout.write(`2-4 가장 오래 막힌 시간 ${lim}분 안 ${pc(stuck.filter((x) => x <= lim).length, R.length)} · `)
  console.log('가운데', r1(med(stuck)), '| ', stuck.map(r1).sort((a, b) => a - b).join(' '))
  const noFall = R.filter((r) => r.endT != null && !r.downs.some((d) => d.t < r.endT))
  console.log('2-5 세계 끝', pc(R.filter((r) => r.endT != null).length, R.length), '쓰러지지 않고 끝', pc(noFall.length, R.length), '그 판의 가운데', r1(med(noFall.map((r) => r.endT))), '초 =', r1(med(noFall.map((r) => r.endT)) / 60), '분 |', noFall.map((r) => Math.round(r.endT)).sort((a, b) => a - b).join(' '))
  console.log('3-1 첫 처치', r1(first('처치')), '정예의 유물', r1(first('정예의 유물')), '첫 수호자', r1(first('수호자를 이김')), '| 가장 늦은 첫 수호자', r1(Math.max(...R.map((r) => r.first['수호자를 이김'] ?? 1e9))))
  const dry = (r, a, b) => { const e = Math.min(b, r.endT ?? b); if (e <= a) return null; const t = [a, ...r.fresh.filter((x) => x.k !== '레벨' && x.t > a && x.t <= e).map((x) => x.t), e]; let m = 0; for (let i = 1; i < t.length; i++) m = Math.max(m, t[i] - t[i - 1]); return m }
  const d1 = R.map((r) => dry(r, 0, 600)), d3 = R.filter((r) => r.endT == null).map((r) => dry(r, 1200, 1800))
  console.log('3-2 새것 없는 가장 긴 구간 처음 10분', r1(med(d1)), '1분 안', pc(d1.filter((x) => x <= 60).length, d1.length), '| 20~30분(끝에 안 닿은 판)', r1(med(d3)), d3.length + '판')
  const W = R.map((r) => { const w = r.windows.filter((x) => x.t <= 600); let n = 0, last = -9; for (const x of w) { if (x.t - last > 0.5) n++; last = x.t } return [w.length, n] })
  console.log('3-3 처음 10분 창 하나씩', med(W.map((x) => x[0])), '묶어서', med(W.map((x) => x[1])), '| 가장 적은 판', Math.min(...W.map((x) => x[0])))
  const byFrom = {}; for (const r of R) for (const w of r.windows) if (w.t <= 600) byFrom[w.from] = (byFrom[w.from] || 0) + 1
  console.log('     창의 까닭(판마다 평균)', Object.entries(byFrom).map(([k, v]) => k + ' ' + r1(v / R.length)).join(' · '))
  const go = R.map((r) => r.more.gapsOut)
  console.log('3-4 빈 화면 (gapsOut)', JSON.stringify(go[0]).slice(0, 120), '30분 가장 긴', r1(med(R.map((r) => r.empty.longestOut))), '가장 긴 판', r1(Math.max(...R.map((r) => r.empty.longestOut))))
  console.log('3-5 다시 맞힘', r1(med(B.map((b) => b.hit))), '가장 늦은', r1(Math.max(...B.map((b) => b.hit ?? 0))))
  console.log('4-5 마을', ['강화', '벼리기', '갈아 끼우기', '수호신 바꾸기'].map((k) => `${k} ${r1(med(R.map((r) => r.more.town[k]?.t)))} (10분 안 ${R.filter((r) => r.more.town[k]?.t <= 600).length})`).join(' · '))
  const won = R.flatMap((r) => r.fights.filter((f) => f.end === '이김')), lost = R.flatMap((r) => r.fights.filter((f) => f.end !== '이김'))
  const M = Array.from({ length: 10 }, (_, i) => med(won.filter((f) => f.r === i + 1).map((f) => f.dt)))
  console.log('6-1 이긴 싸움 가운데', M.map(r1).join(' '), '| 이긴 수', M.map((_, i) => won.filter((f) => f.r === i + 1).length).join(' '), '| 20~90초인 지역', M.filter((x) => x >= 20 && x <= 90).length)
  const late = won.filter((f) => f.r >= 4)
  console.log('     넷째부터 이긴', late.length, '2.5초 안', pc(late.filter((f) => f.dt <= 2.5).length, late.length), '4.5초 안', pc(late.filter((f) => f.dt <= 4.5).length, late.length), '20초 이상', pc(late.filter((f) => f.dt >= 20).length, late.length), '가운데', r1(med(late.map((f) => f.dt))))
  // 길의 위험: 지역마다 처음 지난 것만
  let road = 0, low = 0, die = 0; for (const r of R) { const seen = new Set(); for (const p of r.passes) { if (seen.has(p.r)) continue; seen.add(p.r); if (p.toLair == null && !p.died) continue; road++; if (p.lowOut < 0.5) low++; if (p.died) die++ } }
  console.log('6-5 처음 지난 길', road, '절반 아래', pc(low, road), '길에서 쓰러짐', die)
  // 다시 지날 때
  const Q = []; for (const r of R) { const f = {}; for (const p of r.passes) { if (p.toLair == null) continue; if (!(p.r in f)) { f[p.r] = p; continue } if (p.life === f[p.r].life) continue; Q.push(p.toLair / f[p.r].toLair) } }
  console.log('다시 지날 때 ÷ 처음', r1(med(Q)), '더 느린', pc(Q.filter((x) => x > 1).length, Q.length))
  // 목숨의 길이
  console.log('목숨의 길이(분) 첫', r1(med(L1.map((l) => (l.t1 - l.t0) / 60))), '둘째부터', r1(med(L2.map((l) => (l.t1 - l.t0) / 60))), '모두', r1(med(dead.map((l) => (l.t1 - l.t0) / 60))), '| 쓰러진 횟수', med(R.map((r) => r.downs.length)))
  // 첫 쓰러진 지역의 몰림
  const fr = {}; for (const r of R) if (r.downs[0]) fr[r.downs[0].region] = (fr[r.downs[0].region] || 0) + 1
  console.log('처음 쓰러진 지역', JSON.stringify(fr))
}
