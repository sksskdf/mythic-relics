import { expect, it } from 'vitest'

import { CELL, isWalk } from '../src/game/map'
import { March } from '../src/game/march'
import { freshMeta } from '../src/game/meta'
import { Run, worldMap } from '../src/game/run'
import { viewOf } from '../src/look3d/land'

/** 토르의 유물을 켜지 않은 판. 여섯째 지역의 길 위에 선다 */
function stand() {
  const run = new Run({ ...freshMeta(), best: 5, shrine: 6, reach: 6 }, () => 0.5)
  const [x, y] = run.map.route.find(([x]) => x > run.map.shrines[6]!.x + 240)!
  Object.assign(run.hero, { x, y })
  return { run, way: new March(run), x, y }
}

it('주인공에게서 벽을 돌아 몇째 칸인지 센다: 갈 수 있는 칸은 한 칸 가까운 이웃이 있다', () => {
  const { run, way, x, y } = stand()
  expect(way.steps(x, y)).toBe(0)
  way.survey(null)
  expect(way.steps(x, y)).toBe(1)
  let [far, bent] = [0, 0]
  for (let py = CELL / 2; py < run.map.h; py += CELL)
    for (let px = x - 60 * CELL; px < x + 60 * CELL; px += CELL) {
      const n = way.steps(px, py)
      if (!isWalk(run.map, px, py)) expect(n).toBe(0)
      if (n < 2) continue
      const near = [way.steps(px - CELL, py), way.steps(px + CELL, py), way.steps(px, py - CELL), way.steps(px, py + CELL)].filter(Boolean)
      expect(Math.min(...near)).toBe(n - 1)
      far = Math.max(far, n)
      // 곧게 가면 될 칸보다 많이 드는 데: 벽을 돌았다
      if (n - 1 > Math.abs(Math.floor(px / CELL) - Math.floor(x / CELL)) + Math.abs(Math.floor(py / CELL) - Math.floor(y / CELL))) bent++
    }
  expect(far).toBeGreaterThan(40)
  expect(bent).toBeGreaterThan(0)
})

it('성소 안과 땅 밖은 못 닿는다. 올 놈이 성소 안에 있으면 성소를 무르고 센다', () => {
  const { run, way } = stand()
  const shrine = run.map.shrines[6]!
  way.survey(null)
  expect(way.steps(shrine.x, shrine.y)).toBe(0)
  for (const [px, py] of [[-1, 480], [run.map.w + 1, 480], [run.hero.x, -1], [run.hero.x, run.map.h + 1]] as const) expect(way.steps(px, py)).toBe(0)
  way.survey(run.addFoe('grunt', shrine.x, shrine.y, 6, 0, 0))
  expect(way.steps(shrine.x, shrine.y)).toBeGreaterThan(1)
})

/** 홀로 오는 정예가 벽 모서리에 걸려 영영 못 오던 자리: 주인공이 선 데와 정예가 나서는 쪽. 모퉁이 열이 저마다 다르다. 일곱째 지역 상자의 동쪽 12가 들어 있다 */
const STUCK: [region: number, x: number, y: number, east: number][] = [
  [6, 10039, 635, 1],
  [6, 10390, 323, 1],
  [6, 10613, 483, -1],
  [6, 10674, 429, 1],
  [6, 10355, 285, -1],
  [6, 10848, 424, -1],
  [6, 11492, 407, 1],
  [7, 11816, 318, 1],
  [7, 12429.3, 525.5, 1],
  [7, 12780, 518, 1],
]
/** 가만히 선 주인공에게 정예 하나를 보낸다. 유적과 상자는 뺀 땅이다: 그 싸움이 열리면 홀로가 아니다. 1.5m 까지 오면 true, 5초 동안 0.26m(5) 안에서만 움직였거나 60초가 지나면 false. 한 걸음의 움직임으로 재면 떨며 멎는 것이 안 잡히고, 1/30초로 돌리면 거의 안 멎는다 */
function comes([region, x, y, east]: (typeof STUCK)[number], spawn: number, hz: number, corner?: boolean) {
  let s = 7
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const run = new Run({ ...freshMeta(), best: region - 1, shrine: region, reach: region }, rand, { ...worldMap(), ruins: [], chests: [], secrets: [] }, { sure: true, blows: true, fists: { level: 24 }, sent: true })
  run.pickQueue.length = 0
  run.spawnRadius = spawn
  Object.assign(run.hero, { x, y })
  const way = new March(run)
  way.survey(null)
  const f = run.addFoe('elite', ...way.spot(east)!, region, 0, 0)
  f.aggro = true
  let mark = { x: f.x, y: f.y, i: 0 }
  for (let i = 0; i < 60 * hz; i++) {
    if (i % (0.4 * hz) === 0) way.survey(f)
    way.walk(f, 1 / hz, corner)
    run.step(1 / hz)
    Object.assign(run.hero, { x, y, hp: run.hero.max })
    f.hp = f.max
    expect(run.foes).toEqual([f])
    if (Math.hypot(f.x - x, f.y - y) <= 28.8) return true
    if (Math.hypot(f.x - mark.x, f.y - mark.y) > 5) mark = { x: f.x, y: f.y, i }
    else if (i - mark.i > 5 * hz) return false
  }
  return false
}
/** 앞을 MARCH.speed 만큼만 보던 때 1/120초에서만 멎던 자리: 짧게 보면 트이고, 제 걸음까지 더해 걸으면 막힌다. 1/60초에서는 그때도 왔다 */
const THIN: readonly [(typeof STUCK)[number], size: number][] = [[[7, 12367.5, 551, -1], 0], [[7, 12367.5, 554, -1], 1]]
const SIZES = [viewOf(390, 844).spawn, viewOf(1280, 720).spawn]

it('홀로 오는 놈은 corner 를 켜면 벽 모서리에 걸리지 않는다. 안 켜면 멎던 자리에서 그대로 멎는다', { timeout: 60_000 }, () => {
  for (const at of STUCK)
    for (const spawn of SIZES)
      for (const hz of [60, 120]) {
        const name = `${at.join()} 화면 밖 ${spawn} 1/${hz}초`
        expect(comes(at, spawn, hz, true), name).toBe(true)
        expect(comes(at, spawn, hz), name).toBe(false)
      }
})

it('제 걸음을 더한 길이로만 막히는 자리에서도 걸리지 않는다', () => {
  for (const [at, size] of THIN) expect(comes(at, SIZES[size]!, 120, true), at.join()).toBe(true)
})
