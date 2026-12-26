import { describe, expect, it } from 'vitest'

import { clear } from '../src/game/bear'
import type { Foe, Run } from '../src/game/run'
import { Rush } from '../src/game/rush'
import { body, ground } from './fist-run'

/** 첫 무리가 뛰어오는 길의 셈만 본다: 벽 하나가 선 빈 땅에서 벽 너머의 주인공에게 간다 (길이는 규칙의 것, 1미터가 19쯤) */

const DT = 1 / 60
/** 벽은 x 100에서 108까지, y -tall 에서 tall 까지. arm 은 벽의 두 끝에서 무리 쪽으로 뻗은 길이, more 는 그 밖의 막힌 데 */
function field(tall: number, hero = { x: 200, y: 0 }, arm = 0, more: (x: number, y: number) => boolean = () => false) {
  const blocked = (x: number, y: number) => more(x, y) || x > 100 - (Math.abs(y) > tall - 9 ? arm : 0) && x < 108 && Math.abs(y) < tall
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

  describe('떼(many)', () => {
    /** 규칙이 주인공 쪽으로 한 걸음 민다: 가로로 먼저, 막히면 그 쪽만 멈춘다 */
    const push = (run: Run, f: Foe) => {
      const [dx, dy] = [run.hero.x - f.x, run.hero.y - f.y]
      const d = Math.hypot(dx, dy)
      const pace = f.kind !== 'shooter' || d >= 110 ? f.speed : d < 80 ? -f.speed * 0.6 : 0
      run.slide(f, (dx / d) * pace * DT, (dy / d) * pace * DT)
      f.phase += 1
    }
    const one = (x: number, y: number, more: Partial<Foe> = {}) => Object.assign(foe(x, y), { kind: 'grunt', phase: 0 }, more)

    it('규칙이 민 만큼만 거두고, 서로 밀어낸 것은 남긴다. 규칙이 걸리지 않은 걸음에는 거둘 것이 없다', () => {
      const run = field(60)
      for (const shoved of [0, 3])
        for (const ruled of [true, false]) {
          const [rush, f] = [new Rush(true), one(40, 0)]
          rush.step(run, [f], DT, never, unseen)
          const { x, y } = f
          if (ruled) push(run, f)
          f.y += shoved
          rush.step(run, [f], DT, never, unseen)
          // 한 걸음 뛴 만큼만 남는다. 밀려난 쪽으로는 더 갈 수 있다
          expect(Math.hypot(f.x - x, f.y - y - shoved)).toBeCloseTo(60 * DT, 5)
        }
      // 한 번 걸린 뒤에 멀어져서 규칙이 여러 걸음을 거르면, 그동안에는 물릴 것이 없다
      const [rush, f] = [new Rush(true), one(0, 0)]
      for (const ruled of [false, true, false, false, false, true, false, false]) {
        const { x, y } = f
        if (ruled) push(run, f)
        rush.step(run, [f], DT, never, unseen)
        expect(Math.hypot(f.x - x, f.y - y)).toBeCloseTo(60 * DT, 5)
      }
    })

    it('나무 모서리에 걸쳐 밀려도, 쏘는 놈이 물러서거나 서도, 밀리지 않은 것과 똑같이 온다', () => {
      // 첫 자리는 벽 끝의 바로 위에서 모서리를 스쳐 내려가는 데다: 가로로 먼저 비켜야 세로로 갈 수 있다. 벽이 하나 더 있어 주인공은 아직 안 보인다
      for (const kind of ['runner', 'shooter'] as const)
        for (const [hero, x, y] of [[{ x: 200, y: -40 }, 107.9, 60.1], [{ x: 200, y: 40 }, 107.9, -60.1], [{ x: 200, y: 0 }, 99.8, 60.2], [{ x: 118, y: 0 }, 60, 20], [{ x: 118, y: 0 }, 20, 0], [{ x: 118, y: 0 }, -20, 0]] as const) {
          const run = field(60, hero, 0, (x, y) => x > 160 && x < 168 && Math.abs(y) < 90)
          const [a, b] = [one(x, y, { kind, speed: 44 }), one(x, y, { kind, speed: 44 })]
          const [plain, ruled] = [new Rush(true), new Rush(true)]
          plain.step(run, [a], 0, never, unseen)
          ruled.step(run, [b], 0, never, unseen)
          for (let i = 0; i < 20 && !clear(run, a, hero); i++) {
            plain.step(run, [a], DT, never, unseen)
            push(run, b)
            // 밀린 자리에서 길이 트였으면 이제 곧게 간다
            if (clear(run, b, hero)) break
            ruled.step(run, [b], DT, never, unseen)
            expect(Math.hypot(a.x - b.x, a.y - b.y), `${kind} ${x} ${y} ${i}`).toBeLessThan(1e-6)
          }
        }
    })

    it('내달리는 놈이 나무 앞에서 제자리에 서지 않고, 물러섰다가도 돌아온다', () => {
      const run = field(100, { x: 140, y: 0 }, 110)
      const [rush, f] = [new Rush(true), one(80, 0, { kind: 'runner', speed: 44 })]
      let t = 0
      for (; t < 20 && !clear(run, f, run.hero); t += DT) {
        push(run, f)
        rush.step(run, [f], DT, never, unseen)
      }
      expect(t).toBeLessThan(6)
    })

    it('거두는 만큼이 규칙이 정말 미는 만큼이다: 쏘는 놈은 곁에서 물러서고, 조금 떨어지면 선다', () => {
      for (const kind of ['grunt', 'runner', 'brute', 'shooter'] as const)
        for (const at of [60, 79, 81, 109, 111, 150]) {
          const run = body(1, '컴퓨터', {}, undefined, ground())
          run.first = true
          const h = run.hero
          Object.assign(h, { x: h.x + 900 })
          const f = run.addFoe(kind, h.x + at, h.y, 6, 0, 0)
          Object.assign(f, { aggro: true, cd: 9 })
          const twin = { ...f }
          const { phase } = f
          run.step(DT)
          expect(f.phase).not.toBe(phase)
          push(run, twin)
          expect([f.x, f.y], `${kind} ${at}`).toEqual([expect.closeTo(twin.x, 6), expect.closeTo(twin.y, 6)])
        }
    })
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
