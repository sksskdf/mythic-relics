import { describe, expect, it } from 'vitest'

import { clear } from '../src/game/bear'
import type { Foe, Run } from '../src/game/run'
import { Rush } from '../src/look3d/rush'

/** 첫 무리가 뛰어오는 길의 셈만 본다: 벽 하나가 선 빈 땅에서 벽 너머의 주인공에게 간다 (길이는 규칙의 것, 1미터가 19쯤) */

const DT = 1 / 60
/** 벽은 x 100에서 108까지, y -tall 에서 tall 까지. arm 은 벽의 두 끝에서 무리 쪽으로 뻗은 길이 */
function field(tall: number, hero = { x: 200, y: 0 }, arm = 0) {
  const blocked = (x: number, y: number) => x > 100 - (Math.abs(y) > tall - 9 ? arm : 0) && x < 108 && Math.abs(y) < tall
  return {
    hero, blocked, map: { route: [] },
    slide(e: { x: number; y: number }, dx: number, dy: number) {
      if (dx && !blocked(e.x + dx, e.y)) e.x += dx
      if (dy && !blocked(e.x, e.y + dy)) e.y += dy
    },
  } as unknown as Run
}
const foe = (x: number, y = 0) => ({ x, y, r: 5, kx: 0, ky: 0, stone: 0, speed: 20 }) as Foe
const never = () => {
  throw new Error('다시 세웠다')
}
const unseen = () => false

describe('나무를 돌아오는 무리', () => {
  it('규칙이 곧게 민 것은 거두고, 맞아서 밀린 것은 그대로 둔다', () => {
    const run = field(60)
    for (const [kx, left] of [[0, 0], [90, -12]] as const) {
      const [rush, f] = [new Rush(), foe(40)]
      rush.step(run, [f], DT, never, unseen)
      const { x, y } = f
      // 다음 걸음 앞에 규칙이 밀었다
      f.x -= 12
      f.kx = kx
      rush.step(run, [f], DT, never, unseen)
      expect(Math.hypot(f.x - x - left, f.y - y)).toBeLessThan(60 * DT + 1e-6)
    }
  })

  it('멀면 뛰고, 막혔어도 가까우면 제 걸음으로 돌아온다', () => {
    const far = foe(0)
    new Rush().step(field(60), [far], DT, never, unseen)
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(60 * DT, 6)
    // 벽 바로 너머에 있다
    const near = foe(90)
    new Rush().step(field(12, { x: 118, y: 0 }), [near], DT, never, unseen)
    expect(Math.hypot(near.x - 90, near.y)).toBeCloseTo(20 * DT, 6)
  })

  it('3초 동안 다가오지 못하면 화면 밖에 다시 세우되, 보이는 놈은 옮기지 않는다', () => {
    for (const seen of [false, true]) {
      const run = Object.assign(field(60), { slide() {} })
      const [rush, f] = [new Rush(), foe(40)]
      let t = 0
      for (; t < 6 && f.x === 40; t += DT) rush.step(run, [f], DT, () => ({ x: -500, y: 0 }), () => seen)
      if (seen) expect(f.x).toBe(40)
      else {
        expect(f.x).toBe(-500)
        expect(t).toBeGreaterThan(2.9)
        expect(t).toBeLessThan(3.6)
      }
    }
  })

  it('돌아오는 길이 곧은 거리보다 훨씬 길어도, 다가오는 동안에는 다시 세우지 않는다', () => {
    const run = field(100, { x: 140, y: 0 }, 110)
    const rush = new Rush()
    // 한 걸음에 한 마리만 길을 찾는다: 뒤의 둘은 처음 몇 걸음을 길 없이 간다
    const pack = [foe(80), foe(85, 10), foe(85, -10)]
    let t = 0
    for (; t < 20 && !pack.every((f) => clear(run, f, run.hero)); t += DT) rush.step(run, pack, DT, never, unseen)
    // 벽이 가리지 않는 데까지 왔다. 곧게는 1초 거리고, 3초가 넘으면 걸린 것으로 치는 때다
    expect(t).toBeGreaterThan(3)
    expect(t).toBeLessThan(12)
  })
})
