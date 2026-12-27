import { expect, it } from 'vitest'

import { CELL, isWalk } from '../src/game/map'
import { March } from '../src/game/march'
import { freshMeta } from '../src/game/meta'
import { Run } from '../src/game/run'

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
