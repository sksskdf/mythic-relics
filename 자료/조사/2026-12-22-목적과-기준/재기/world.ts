// 세계 배치에서 지역마다 들를 곳의 수와, 길을 따라 걸을 때 다음 무언가까지의 거리를 잰다
import { REGION_COUNT, buildMap, regionName, regionOf } from '../../src/game/map'
/** 주인공의 기본 속도 (src/game/run.ts stats(): 68, 유물 · 장비 없이) */
const SPEED = 68
export function world(sights: Record<string, { at: { x: number; y: number } | null }>) {
  const m = buildMap()
  const cum = [0]
  for (let i = 1; i < m.route.length; i++) cum.push(cum[i - 1]! + Math.hypot(m.route[i]![0] - m.route[i - 1]![0], m.route[i]![1] - m.route[i - 1]![1]))
  const at = (x: number, y: number) => {
    let b = 0
    let bd = Infinity
    m.route.forEach(([px, py], i) => {
      const d = Math.hypot(px - x, py - y)
      if (d < bd) { bd = d; b = i }
    })
    return cum[b]!
  }
  type T = { k: string; r: number; s: number }
  const things: T[] = []
  const put = (k: string, r: number, x: number, y: number) => things.push({ k, r, s: at(x, y) })
  for (const s of m.shrines) put('성소', s.region, s.x, s.y)
  for (const l of m.lairs) put('수호자', l.region, l.x, l.y)
  for (const p of m.packs) put(p.relic ? '정예' : m.chests.some((c) => c.region === p.region && Math.hypot(c.x - p.x, c.y - p.y) < 60) ? '보물 숲을 지키는 무리' : '무리', p.region, p.x, p.y)
  for (const a of m.ambushes) put('에워싸는 싸움터', a.region, a.x, a.y)
  for (const u of m.ruins) put('숨은 유적', u.region, u.x, u.y)
  for (const u of m.secrets) put('비밀 신단', u.region, u.x, u.y)
  for (const c of m.chests) put('보물 숲', c.region, c.x, c.y)
  // 큰 볼거리: 실제 게임을 띄워 읽은 자리 (sights.mjs). 놓이지 않은 지역은 없다
  for (const [r, s] of Object.entries(sights)) if (s.at) put('큰 볼거리', +r, s.at.x, s.at.y)
  const sets: Record<string, (k: string) => boolean> = {
    '무엇이든': (k) => k !== '보물 숲을 지키는 무리',
    '무리를 뺀 것': (k) => !k.includes('무리') && k !== '에워싸는 싸움터',
    '곁길과 볼거리만': (k) => ['숨은 유적', '비밀 신단', '보물 숲', '큰 볼거리'].includes(k),
  }
  const kinds = ['숨은 유적', '보물 숲', '비밀 신단', '큰 볼거리', '정예', '무리', '에워싸는 싸움터']
  return {
    speed: SPEED,
    regions: Array.from({ length: REGION_COUNT }, (_, i) => {
      const r = i + 1
      const idx = m.route.map(([x], k) => (regionOf(x) === r ? k : -1)).filter((k) => k >= 0)
      const a = cum[idx[0]!]!
      const b = cum[idx.at(-1)!]!
      const longest: Record<string, number> = {}
      for (const [name, ok] of Object.entries(sets)) {
        // 그 지역에서 시작해 다음 것까지 (지역 경계는 무언가로 치지 않는다. 지역에 들어선 자리에서도 센다)
        const all = [...things.filter((t) => ok(t.k)).map((t) => t.s), cum.at(-1)!].sort((x, y) => x - y)
        const from = [a, ...all.filter((s) => s >= a && s < b)]
        longest[name] = Math.round(Math.max(...from.map((s) => all.find((x) => x > s + 1e-6)! - s)) / SPEED * 10) / 10
      }
      return { r, name: regionName(r), count: Object.fromEntries(kinds.map((k) => [k, things.filter((t) => t.k === k && t.r === r).length])), foes: m.packs.filter((p) => p.region === r).reduce((n, p) => n + p.kinds.length, 0), walk: Math.round((b - a) / SPEED * 10) / 10, longest }
    }),
  }
}
