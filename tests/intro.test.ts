import { describe, expect, it } from 'vitest'

import { BEAR_TIME, type BearPhase } from '../src/game/bear'
import { Acting } from '../src/look3d/intro/acting'
import { bearCues } from '../src/look3d/intro/beast'
import type { Mover } from '../src/look3d/moves'

/** 인트로의 대본과 규칙이 함께 쓰는 연기 */
describe('곰의 몸짓', () => {
  it('상태가 바뀌는 순간에 튀지 않는다', () => {
    const chain: [BearPhase, number][] = [['shove', BEAR_TIME.shove], ['aim', BEAR_TIME.aim], ['strike', BEAR_TIME.strike], ['stuck', BEAR_TIME.stuck], ['rest', BEAR_TIME.rest]]
    for (let i = 1; i < chain.length; i++) {
      const [was, now] = [bearCues(...chain[i - 1]!), bearCues(chain[i]![0], 0)]
      for (const k of ['roar', 'shove', 'rear', 'slam'] as const) expect(Math.abs(was[k] - now[k]), `${chain[i - 1]![0]} → ${chain[i]![0]} ${k}`).toBeLessThan(0.01)
    }
  })
  it('겨누는 동안 끝까지 일어서고, 규칙이 때리는 순간에 앞발이 땅에 닿는다', () => {
    expect(bearCues('aim', 1)).toMatchObject({ rear: 1, slam: 0 })
    expect(bearCues('strike', 0.05).slam).toBe(0)
    expect(bearCues('strike', BEAR_TIME.strike).slam).toBe(1)
    expect(bearCues('stuck', 0.8).slam).toBe(1)
  })
})

describe('주인공의 연기', () => {
  const mover = () => {
    const seen: number[] = []
    class Fake {
      rule = { vx: 3, vz: 4 }
      yawTo = 0
      stance() {
        const hand = { at: [0, 0, 0], elbow: [0, 0, 0], twist: 0, bend: 0, touch: [0, 0, 0], hold: 0 }
        return { shift: [0, 0, 0], hip: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], hands: [hand, hand] }
      }
      turn() {
        seen.push(this.rule.vx, this.yawTo)
      }
    }
    return { fake: new Fake(), seen }
  }
  it('정한 쪽을 보는 동안에도 걷는 빠르기는 그대로 돌려놓는다', () => {
    const { fake, seen } = mover()
    const acting = new Acting(fake as unknown as Mover)
    acting.face = 1.5
    fake.turn()
    expect(seen).toEqual([0, 1.5])
    expect(fake.rule).toEqual({ vx: 3, vz: 4 })
  })
  it('물러나면 데모의 몸짓이 그대로 돌아온다', () => {
    const { fake } = mover()
    const [stance, turn, plain] = [fake.stance, fake.turn, fake.stance()]
    const acting = new Acting(fake as unknown as Mover)
    acting.set({ brace: 1, reel: 1 })
    expect(fake.stance()).not.toEqual(plain)
    acting.release()
    expect(fake.stance).toBe(stance)
    expect(fake.turn).toBe(turn)
    expect(fake.stance()).toEqual(plain)
  })
})
