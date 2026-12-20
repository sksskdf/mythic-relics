// 검증 #260: probe 의 rows.json 을 읽어 경우마다 범위를 프레임별 좌표로 다시 셈하고, 도구가 적은 값과 견주고, 끝의 기준을 가린다.
// 사용법: node test-results/verify-260/mine/analyze.mjs <폴더> [<폴더> …]
import { readFileSync } from 'node:fs'

const rg = (rec) => {
  const xs = rec.map((r) => r.x).filter((v) => v != null), ys = rec.map((r) => r.y).filter((v) => v != null)
  return { n: rec.length, x: xs.length ? +(Math.max(...xs) - Math.min(...xs)).toFixed(2) : null, y: ys.length ? +(Math.max(...ys) - Math.min(...ys)).toFixed(2) : null }
}
const same = (a, b) => a && b && a.n === b.n && a.x === b.x && a.y === b.y
const s = (r) => (r ? `${r.x}/${r.y}` : '-')
const zero = (r) => r && r.x === 0 && r.y === 0

const summary = []
for (const dir of process.argv.slice(2)) {
  const J = JSON.parse(readFileSync(`${dir}/rows.json`, 'utf8'))
  const lines = []
  const crit = {}
  let allMatch = true
  const flags = []
  for (const c of J.cases) {
    if (c.error) {
      lines.push(`${c.case}: 오류 ${c.error}`)
      flags.push(`${c.case} error`)
      allMatch = false
      continue
    }
    if (c.dropped?.length) flags.push(`${c.case} dropped ${c.dropped.length}`)
    if (c.interfered) flags.push(`${c.case} interfered`)
    if (c.otherEvents?.length) flags.push(`${c.case} otherEvents ${c.otherEvents.length}`)
    if (c.errors?.length) flags.push(`${c.case} pageErrors ${c.errors.length}`)
    const mine = {}
    if (c.case === 'relic') {
      const rel = (a, b) => c.frames.filter((r) => r.rel >= a && r.rel <= b)
      mine['1-10'] = rg(rel(1, 10))
      mine['20-60'] = rg(rel(20, 60))
      mine.pick30 = rg(c.pick)
      // 고르기 창이 뜬 30프레임 동안 화면이 정말 pick 인가
      mine.pickAllPick = c.pick.every((r) => r.screen === 'pick')
    } else {
      mine.open30 = rg(c.open)
      mine.openAllScreen = [...new Set(c.open.map((r) => r.screen))].join(',')
      if (c.closed) {
        mine.closed10 = rg(c.closed.slice(0, 10))
        mine.closed30 = rg(c.closed)
        const b = c.before[29], tail = c.closed.slice(20)
        mine.camDrift = { x: Math.max(...tail.map((r) => Math.abs(r.x - b.x))), y: Math.max(...tail.map((r) => Math.abs(r.y - b.y))) }
        mine.closedAllWorld = c.closed.every((r) => r.screen === 'world')
      }
      if (c.shakeFrame) {
        const b = c.before[29]
        mine.shakeOff = { x: +(c.shakeFrame.x - b.x).toFixed(2), y: +(c.shakeFrame.y - b.y).toFixed(2) }
      }
    }
    for (const k of Object.keys(c.ranges)) if (!same(c.ranges[k], mine[k])) { allMatch = false; flags.push(`${c.case} ${k} mismatch tool ${s(c.ranges[k])} mine ${s(mine[k])}`) }
    if (c.camDrift && (c.camDrift.x !== mine.camDrift.x || c.camDrift.y !== mine.camDrift.y)) { allMatch = false; flags.push(`${c.case} camDrift mismatch`) }
    crit[c.case] = { ...mine, allStopped: c.allStopped, pickOpenRel: c.pickOpenRel, attempt: c.attempt }
    const parts = Object.entries(mine).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => `${k} ${s(v)}`)
    lines.push(`${c.case.padEnd(8)} ${parts.join('  ')}${mine.openAllScreen ? `  screens[${mine.openAllScreen}]` : ''}${c.allStopped !== undefined ? `  allStopped ${c.allStopped}` : ''}${c.pickOpenRel ? `  pickOpenRel ${c.pickOpenRel}` : ''}  attempt ${c.attempt}`)
  }
  // 끝의 기준 (고친 뒤 기준값: 1 창 0 / 2 닫은 뒤 30 · camDrift 0 / 3 hitstop ≥5 두 축 / 4 relic 1-10 ≥2 한 축 · 20-60 0 · pick30 0 / 7 still 0)
  const C = crit
  const k1 = ['pause', 'pick', 'build'].every((k) => zero(C[k]?.open30))
  const k2 = ['pause', 'build'].every((k) => zero(C[k]?.closed30) && C[k]?.camDrift.x === 0 && C[k]?.camDrift.y === 0)
  const k3 = C.hitstop && C.hitstop.open30.x >= 5 && C.hitstop.open30.y >= 5
  const k4 = C.relic && (C.relic['1-10'].x >= 2 || C.relic['1-10'].y >= 2) && zero(C.relic['20-60']) && zero(C.relic.pick30)
  const k7 = C.still && zero(C.still.open30) && zero(C.still.closed30) && C.still.camDrift.x === 0 && C.still.camDrift.y === 0
  // 고치기 전 모습: 창 ≥5 · 닫은 뒤 첫 10 ≥2
  const pre1 = ['pause', 'pick', 'build'].every((k) => C[k] && C[k].open30.x >= 5 && C[k].open30.y >= 5)
  const pre2 = ['pause', 'build'].every((k) => C[k] && (C[k].closed10.x >= 2 || C[k].closed10.y >= 2))
  console.log(`\n== ${dir} (${J.size}, dist ${J.dist})`)
  for (const l of lines) console.log('  ' + l)
  console.log(`  도구 값과 다시 셈한 값 일치: ${allMatch}   걸린 것: ${flags.length ? flags.join('; ') : '없음'}`)
  console.log(`  기준(고친 뒤 꼴) 1:${k1} 2:${k2} 3:${k3} 4:${k4} 7:${k7}   고치기 전 꼴(창≥5 두 축:${pre1}, 닫은 뒤10≥2:${pre2})`)
  summary.push({ dir, size: J.size, dist: J.dist, allMatch, flags, k1, k2, k3, k4, k7, pre1, pre2, crit })
}
